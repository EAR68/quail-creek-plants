-- Field-photo cap counts only photos added by this feature.
-- Apply after 20261210220000_admin_add_location_followup.sql.
-- Not applied by this change. Catalog photos on the same spot do not count.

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

  -- Catalog photos do not count. Only photos this feature already attached.
  if (
    select count(*)
    from field_admin.location_adds as added
    where added.location_id = p_location_id
      and added.event = 'photo'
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

