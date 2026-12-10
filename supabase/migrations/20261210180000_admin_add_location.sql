-- Add plant here (P1). Additive: a private audit table and three admin RPCs.
-- Apply on staging first. Do not apply to production until that review is done.
-- Does not change yard_spots_publishable, photo_spots, plant_locations_guard,
-- existing grants, or the Curator's storage policies.
--
-- admin_add_location returns a nearby same-plant pin as a normal jsonb result
-- ({ok:false, code:possible_duplicate, near_location_id, meters}), not an exception.
-- A private-yard pin is approved only when owner_ok is true (location_owner_ok).
-- Otherwise it is pending. A public pin is approved immediately.
-- admin_remove_added_location deletes photo rows before the spot. The app
-- deletes the storage objects from the returned paths.

create table if not exists field_admin.location_adds (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  event text not null,
  location_id text not null,
  plant_id text not null,
  photo_id uuid,
  file text,
  lat numeric(10, 6),
  lon numeric(10, 6),
  accuracy_m numeric,
  source text,
  nearby_override boolean not null default false,
  private_yard boolean not null default false,
  owner_ok boolean not null default false,
  actor_id uuid not null,
  actor_email text not null,
  actor_display_name text not null,
  client_request_id uuid not null,
  community_id text not null default 'quail-creek',
  created_at timestamptz not null default pg_catalog.now(),
  constraint location_adds_event check (event in ('add', 'photo', 'remove')),
  constraint location_adds_email check (position('@' in actor_email) > 1),
  constraint location_adds_request_id unique (client_request_id),
  constraint location_adds_source check (
    event <> 'add' or source in ('drag', 'arrows', 'gps')
  )
);

alter table field_admin.location_adds add column if not exists private_yard boolean not null default false;
alter table field_admin.location_adds add column if not exists owner_ok boolean not null default false;
alter table field_admin.location_adds add column if not exists nearby_override boolean not null default false;

create index if not exists location_adds_location_idx
  on field_admin.location_adds (location_id, created_at);

comment on table field_admin.location_adds is
  'Pins, photos, and removals from Add plant here. Not readable by residents.';

alter table field_admin.location_adds enable row level security;
alter table field_admin.location_adds force row level security;
revoke all on table field_admin.location_adds from public, anon, authenticated, service_role;

create or replace function field_admin.add_location(
  p_request_id uuid,
  p_location_id text,
  p_plant_id text,
  p_lat numeric,
  p_lon numeric,
  p_accuracy_m numeric,
  p_source text,
  p_allow_nearby boolean default false,
  p_private_yard boolean default false,
  p_owner_ok boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_lat numeric(10, 6);
  v_lon numeric(10, 6);
  v_expected text;
  v_prior field_admin.location_adds%rowtype;
  v_near_id text;
  v_near_m numeric;
  v_private boolean;
  v_owner boolean;
  v_status text;
  v_note text;
  v_accuracy text;
  v_revision bigint;
  v_club_m numeric;
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_location_id is null or p_plant_id is null then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  if p_source is null or p_source not in ('drag', 'arrows', 'gps') then
    raise exception 'bad_source' using errcode = '22023';
  end if;
  if p_plant_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'bad_location_id' using errcode = '22023';
  end if;

  v_lat := field_admin.round6(p_lat);
  v_lon := field_admin.round6(p_lon);
  if v_lat < -90 or v_lat > 90 or v_lon < -180 or v_lon > 180 then
    raise exception 'bad_coordinate' using errcode = '23514';
  end if;

  v_expected := p_plant_id || '-field-' || split_part(p_request_id::text, '-', 1);
  if p_location_id is distinct from v_expected then
    raise exception 'bad_location_id' using errcode = '22023';
  end if;

  v_private := coalesce(p_private_yard, false);
  v_owner := v_private and coalesce(p_owner_ok, false);

  select prior.*
    into v_prior
  from field_admin.location_adds as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.event is distinct from 'add'
       or v_prior.location_id is distinct from p_location_id
       or v_prior.plant_id is distinct from p_plant_id
       or v_prior.lat is distinct from v_lat
       or v_prior.lon is distinct from v_lon
       or v_prior.source is distinct from p_source
       or v_prior.nearby_override is distinct from coalesce(p_allow_nearby, false)
       or v_prior.private_yard is distinct from v_private
       or v_prior.owner_ok is distinct from v_owner then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'status', (select loc.status from public.plant_locations as loc where loc.id = p_location_id),
      'private_yard', v_private,
      'revision', v_revision
    );
  end if;

  perform 1
  from public.plants as plant
  where plant.id = p_plant_id
    and plant.community_id = 'quail-creek'
  for update;

  if not found then
    raise exception 'plant_not_found' using errcode = 'P0002';
  end if;

  if exists (select 1 from public.plant_locations as loc where loc.id = p_location_id) then
    raise exception 'bad_location_id' using errcode = '23505';
  end if;

  if exists (
    select 1
    from public.plant_locations as other
    where other.plant_id = p_plant_id
      and other.lat = v_lat
      and other.lon = v_lon
  ) then
    raise exception 'same_plant_overlap' using errcode = '23505';
  end if;

  v_club_m := field_admin.meters_between(v_lat, v_lon, 31.892692, -110.941624);
  if v_club_m > 5000 then
    raise exception 'too_far_from_community' using errcode = 'P0001';
  end if;

  if coalesce(p_allow_nearby, false) = false then
    select other.id, round(field_admin.meters_between(v_lat, v_lon, other.lat, other.lon), 1)
      into v_near_id, v_near_m
    from public.plant_locations as other
    where other.plant_id = p_plant_id
      and other.community_id = 'quail-creek'
      and not (other.lat = v_lat and other.lon = v_lon)
      and field_admin.meters_between(v_lat, v_lon, other.lat, other.lon) <= 15
    order by field_admin.meters_between(v_lat, v_lon, other.lat, other.lon)
    limit 1;
    if v_near_id is not null then
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'code', 'possible_duplicate',
        'near_location_id', v_near_id,
        'meters', v_near_m
      );
    end if;
  end if;

  v_status := case when v_private and not v_owner then 'pending' else 'approved' end;
  v_note := case when v_private then 'View from sidewalk—private property' else null end;
  if p_source = 'gps' and p_accuracy_m is not null then
    v_accuracy := 'phone GPS ±' || pg_catalog.round(p_accuracy_m)::text || ' m (field add)';
  elsif p_source = 'gps' then
    v_accuracy := 'phone GPS (field add)';
  else
    v_accuracy := 'field add, pin placed by hand';
  end if;

  insert into public.plant_locations (
    id, plant_id, lat, lon, accuracy, recorded_on, public_note, private_note,
    path_name, path_name_note, status, private_yard, species_unconfirmed,
    owner_ok_at, owner_ok_by, community_id
  ) values (
    p_location_id,
    p_plant_id,
    v_lat,
    v_lon,
    v_accuracy,
    (pg_catalog.timezone('America/Phoenix', pg_catalog.now()))::date,
    v_note,
    null,
    null,
    null,
    v_status,
    v_private,
    false,
    case when v_owner then pg_catalog.now() else null end,
    case when v_owner then v_name else null end,
    'quail-creek'
  );

  insert into field_admin.location_adds (
    event, location_id, plant_id, lat, lon, accuracy_m, source, nearby_override,
    private_yard, owner_ok, actor_id, actor_email, actor_display_name,
    client_request_id, community_id
  ) values (
    'add', p_location_id, p_plant_id, v_lat, v_lon, p_accuracy_m, p_source,
    coalesce(p_allow_nearby, false), v_private, v_owner,
    v_actor, v_email, v_name, p_request_id, 'quail-creek'
  );

  v_revision := field_admin.bump_revision();
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'status', v_status,
    'private_yard', v_private,
    'public_note', v_note,
    'revision', v_revision
  );
exception
  when unique_violation then
    if position('location_adds_request_id' in sqlerrm) > 0 then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    raise exception 'same_plant_overlap' using errcode = '23505';
end;
$function$;

create or replace function field_admin.add_location_photo(
  p_request_id uuid,
  p_location_id text,
  p_photo_id uuid,
  p_file text,
  p_caption text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_plant_id text;
  v_common text;
  v_caption text;
  v_sort integer;
  v_revision bigint;
  v_prior field_admin.location_adds%rowtype;
  v_existing_file text;
  v_existing_location text;
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_location_id is null or p_photo_id is null or p_file is null then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  if p_file is distinct from 'field_' || p_photo_id::text || '.jpg' then
    raise exception 'bad_request' using errcode = '22023';
  end if;

  select prior.*
    into v_prior
  from field_admin.location_adds as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.event is distinct from 'photo'
       or v_prior.location_id is distinct from p_location_id
       or v_prior.photo_id is distinct from p_photo_id
       or v_prior.file is distinct from p_file then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'photo_id', p_photo_id,
      'revision', v_revision
    );
  end if;

  select loc.plant_id
    into v_plant_id
  from public.plant_locations as loc
  where loc.id = p_location_id
    and loc.community_id = 'quail-creek'
  for update;

  if v_plant_id is null then
    raise exception 'spot_not_found' using errcode = 'P0002';
  end if;

  select photo.file, photo.location_id
    into v_existing_file, v_existing_location
  from public.photos as photo
  where photo.id = p_photo_id;

  if v_existing_file is not null then
    if v_existing_file is distinct from p_file or v_existing_location is distinct from p_location_id then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'photo_id', p_photo_id,
      'revision', v_revision
    );
  end if;

  if not exists (
    select 1
    from storage.objects as object
    where object.bucket_id = 'plant-photos'
      and object.name = v_plant_id || '/' || p_file
  ) then
    raise exception 'photo_not_uploaded' using errcode = 'P0001';
  end if;

  if (
    select count(*)
    from public.photos as photo
    where photo.location_id = p_location_id
  ) >= 12 then
    raise exception 'too_many_photos' using errcode = 'P0001';
  end if;

  select plant.common_name
    into v_common
  from public.plants as plant
  where plant.id = v_plant_id;

  v_caption := nullif(pg_catalog.btrim(coalesce(p_caption, '')), '');
  if v_caption is null then
    v_caption := coalesce(v_common, 'Plant') || ': a photo from this spot';
  end if;

  select coalesce(max(photo.sort_order), -1) + 1
    into v_sort
  from public.photos as photo
  where photo.plant_id = v_plant_id;

  insert into public.photos (id, plant_id, file, caption, sort_order, location_id, community_id)
  values (p_photo_id, v_plant_id, p_file, v_caption, v_sort, p_location_id, 'quail-creek');

  insert into field_admin.location_adds (
    event, location_id, plant_id, photo_id, file,
    actor_id, actor_email, actor_display_name, client_request_id, community_id
  ) values (
    'photo', p_location_id, v_plant_id, p_photo_id, p_file,
    v_actor, v_email, v_name, p_request_id, 'quail-creek'
  );

  v_revision := field_admin.bump_revision();
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'photo_id', p_photo_id,
    'file', v_plant_id || '/' || p_file,
    'revision', v_revision
  );
end;
$function$;

create or replace function field_admin.remove_added_location(
  p_request_id uuid,
  p_location_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_email text;
  v_name text;
  v_add field_admin.location_adds%rowtype;
  v_prior field_admin.location_adds%rowtype;
  v_lat numeric(10, 6);
  v_lon numeric(10, 6);
  v_plant_id text;
  v_files jsonb;
  v_revision bigint;
begin
  select actor.user_id, actor.email, actor.display_name
    into v_actor, v_email, v_name
  from field_admin.actor() as actor;

  if p_request_id is null or p_location_id is null or length(pg_catalog.btrim(p_location_id)) = 0 then
    raise exception 'bad_request' using errcode = '22023';
  end if;

  select prior.*
    into v_prior
  from field_admin.location_adds as prior
  where prior.client_request_id = p_request_id;

  if v_prior.id is not null then
    if v_prior.actor_id is distinct from v_actor
       or v_prior.event is distinct from 'remove'
       or v_prior.location_id is distinct from p_location_id then
      raise exception 'request_mismatch' using errcode = 'P0001';
    end if;
    select coalesce(pg_catalog.jsonb_agg(added.plant_id || '/' || added.file order by added.created_at), '[]'::jsonb)
      into v_files
    from field_admin.location_adds as added
    where added.location_id = p_location_id
      and added.event = 'photo'
      and added.file is not null;
    select settings.catalog_revision into v_revision
    from public.catalog_settings as settings
    where settings.id = 1;
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'replayed', true,
      'location_id', p_location_id,
      'files', v_files,
      'revision', v_revision
    );
  end if;

  select loc.plant_id, loc.lat, loc.lon
    into v_plant_id, v_lat, v_lon
  from public.plant_locations as loc
  where loc.id = p_location_id
  for update;

  if v_plant_id is null then
    raise exception 'spot_not_found' using errcode = 'P0002';
  end if;

  select added.*
    into v_add
  from field_admin.location_adds as added
  where added.location_id = p_location_id
    and added.event = 'add'
  order by added.created_at
  limit 1;

  if v_add.id is null then
    raise exception 'not_added_in_field' using errcode = 'P0001';
  end if;

  if v_lat is distinct from v_add.lat or v_lon is distinct from v_add.lon then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from field_admin.location_audit as audit
    where audit.location_id = p_location_id
      and audit.action = 'move'
      and audit.created_at > v_add.created_at
  ) then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.photos as photo
    where photo.location_id = p_location_id
      and not exists (
        select 1
        from field_admin.location_adds as added
        where added.event = 'photo'
          and added.photo_id = photo.id
          and added.location_id = p_location_id
      )
  ) then
    raise exception 'spot_changed' using errcode = 'P0001';
  end if;

  select coalesce(pg_catalog.jsonb_agg(photo.plant_id || '/' || photo.file order by photo.sort_order), '[]'::jsonb)
    into v_files
  from public.photos as photo
  where photo.location_id = p_location_id;

  delete from public.photos as photo
  where photo.location_id = p_location_id;

  delete from field_admin.spot_state as state
  where state.location_id = p_location_id;

  delete from public.plant_locations as loc
  where loc.id = p_location_id;

  insert into field_admin.location_adds (
    event, location_id, plant_id,
    actor_id, actor_email, actor_display_name, client_request_id, community_id
  ) values (
    'remove', p_location_id, v_plant_id,
    v_actor, v_email, v_name, p_request_id, 'quail-creek'
  );

  v_revision := field_admin.bump_revision();
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'replayed', false,
    'location_id', p_location_id,
    'files', coalesce(v_files, '[]'::jsonb),
    'revision', v_revision
  );
end;
$function$;

create or replace function public.admin_add_location(
  request_id uuid,
  location_id text,
  plant_id text,
  lat numeric,
  lon numeric,
  accuracy_m numeric,
  source text,
  allow_nearby boolean default false,
  private_yard boolean default false,
  owner_ok boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.add_location(
    request_id, location_id, plant_id, lat, lon, accuracy_m, source,
    allow_nearby, private_yard, owner_ok
  );
  return v_result;
end;
$function$;

create or replace function public.admin_add_location_photo(
  request_id uuid,
  location_id text,
  photo_id uuid,
  file text,
  caption text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.add_location_photo(request_id, location_id, photo_id, file, caption);
  return v_result;
end;
$function$;

create or replace function public.admin_remove_added_location(
  request_id uuid,
  location_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.remove_added_location(request_id, location_id);
  return v_result;
end;
$function$;

revoke all on function field_admin.add_location(uuid, text, text, numeric, numeric, numeric, text, boolean, boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function field_admin.add_location_photo(uuid, text, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function field_admin.remove_added_location(uuid, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_add_location(uuid, text, text, numeric, numeric, numeric, text, boolean, boolean, boolean) from public, anon, authenticated, service_role;
revoke all on function public.admin_add_location_photo(uuid, text, uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.admin_remove_added_location(uuid, text) from public, anon, authenticated, service_role;

grant execute on function field_admin.add_location(uuid, text, text, numeric, numeric, numeric, text, boolean, boolean, boolean) to authenticated;
grant execute on function field_admin.add_location_photo(uuid, text, uuid, text, text) to authenticated;
grant execute on function field_admin.remove_added_location(uuid, text) to authenticated;
grant execute on function public.admin_add_location(uuid, text, text, numeric, numeric, numeric, text, boolean, boolean, boolean) to authenticated;
grant execute on function public.admin_add_location_photo(uuid, text, uuid, text, text) to authenticated;
grant execute on function public.admin_remove_added_location(uuid, text) to authenticated;
