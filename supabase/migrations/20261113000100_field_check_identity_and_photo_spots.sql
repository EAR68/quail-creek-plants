-- Follow-up for staging after 20261112230000_field_check. Do not edit the
-- applied migrations. Apply this file on qcw-staging only until Eric
-- approves production.

-- Who am I runs as the owner, so a signed-in admin can learn their own
-- name without a grant on field_admin.admins.

create or replace function field_admin.am_i_admin()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_name text;
begin
  if not field_admin.is_admin() then
    return pg_catalog.jsonb_build_object('admin', false);
  end if;
  select pg_catalog.btrim(admins.display_name)
    into v_name
  from field_admin.admins as admins
  where admins.user_id = auth.uid();
  if v_name is null or v_name = '' then
    v_name := 'Team member';
  end if;
  return pg_catalog.jsonb_build_object('admin', true, 'display_name', v_name);
end;
$function$;

revoke all on function field_admin.am_i_admin() from public, anon, authenticated, service_role;
grant execute on function field_admin.am_i_admin() to authenticated;

create or replace function public.admin_am_i_admin()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select field_admin.am_i_admin();
$function$;

revoke all on function public.admin_am_i_admin() from public, anon, authenticated, service_role;
grant execute on function public.admin_am_i_admin() to authenticated;

-- A photo belongs to a spot only when both rows name the same plant.
-- The view stays security definer so anon can see the link without a
-- grant on photos.location_id. That matches production.

create or replace view public.photo_spots
with (security_invoker = false) as
select photos.id as photo_id, photos.plant_id, photos.location_id
from public.photos
join public.plant_locations
  on plant_locations.id = photos.location_id
 and plant_locations.plant_id = photos.plant_id
where plant_locations.status = 'approved'
  and (
    plant_locations.private_yard = false
    or coalesce((select catalog_settings.yard_spots_publishable from public.catalog_settings), false)
  );

revoke all on table public.photo_spots from public, anon, authenticated;
grant select on table public.photo_spots to anon, authenticated;

-- The approval-preserving flag is transaction-local. Clear it before the
-- wrapper returns so a later statement in the same transaction is an
-- ordinary edit again.

create or replace function public.admin_move_spot(
  location_id text,
  lat numeric,
  lon numeric,
  base_lat numeric,
  base_lon numeric,
  request_id uuid,
  source text,
  allow_far boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.move_spot(
    location_id, lat, lon, base_lat, base_lon, request_id, source, coalesce(allow_far, false)
  );
  perform set_config('field_admin.preserve_approval', 'off', true);
  return v_result;
end;
$function$;

create or replace function public.admin_undo_spot(
  location_id text,
  request_id uuid,
  undo_of uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  v_result := field_admin.undo_spot(location_id, request_id, undo_of);
  perform set_config('field_admin.preserve_approval', 'off', true);
  return v_result;
end;
$function$;

revoke all on function public.admin_move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.admin_undo_spot(text, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.admin_move_spot(text, numeric, numeric, numeric, numeric, uuid, text, boolean) to authenticated;
grant execute on function public.admin_undo_spot(text, uuid, uuid) to authenticated;
