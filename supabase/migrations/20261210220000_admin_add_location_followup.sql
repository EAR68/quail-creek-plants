-- Add plant here follow-up. Does not edit the earlier P1/P2 migrations.
-- Apply on staging after those two. Not applied by this change.
--
-- admin_add_location_photo now refuses a sixth photo on the spot (the phone
-- allows at most 5). admin_remove_added_location only removes a spot this
-- same admin added; the 10 second undo is an app toast, not a server window.
-- admin_my_added_locations returns this admin's still-existing private-yard
-- spots from this feature, including pending and owner-OK rows the public
-- catalog hides.
--
-- A byte-size cap on field_ uploads is not in this migration. Storage insert
-- policies cannot reliably see the object size (metadata.size is not
-- guaranteed when WITH CHECK runs), and the register call only receives the
-- object path.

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
  ) >= 5 then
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

  if v_add.id is null or v_add.actor_id is distinct from v_actor then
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


create or replace function field_admin.my_added_locations()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid;
  v_rows jsonb;
begin
  select actor.user_id into v_actor from field_admin.actor() as actor;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'location_id', loc.id,
    'plant_id', loc.plant_id,
    'lat', loc.lat,
    'lon', loc.lon,
    'status', loc.status,
    'private_yard', loc.private_yard,
    'public_note', loc.public_note,
    'path_name', loc.path_name
  ) order by added.created_at), '[]'::jsonb)
    into v_rows
  from field_admin.location_adds as added
  join public.plant_locations as loc on loc.id = added.location_id
  where added.event = 'add'
    and added.actor_id = v_actor
    and loc.private_yard = true
    and not exists (
      select 1
      from field_admin.location_adds as removed
      where removed.event = 'remove'
        and removed.location_id = added.location_id
        and removed.created_at >= added.created_at
    );

  return v_rows;
end;
$function$;

create or replace function public.admin_my_added_locations()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.my_added_locations();
  return v_result;
end;
$function$;

revoke all on function field_admin.my_added_locations() from public, anon, authenticated, service_role;
revoke all on function public.admin_my_added_locations() from public, anon, authenticated, service_role;
grant execute on function field_admin.my_added_locations() to authenticated;
grant execute on function public.admin_my_added_locations() to authenticated;
