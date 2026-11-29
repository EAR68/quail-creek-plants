-- Applied to qcw-production 2026-11-29 (version 20261129181023).
-- Public photo-to-spot links. The anon role can read photo columns, but not location_id
-- on the table. Approved, publishable spots are exposed through photo_spots.

alter table public.photos
  add column if not exists location_id text null references public.plant_locations (id) on delete set null;

create index if not exists photos_location_id_idx on public.photos (location_id);

revoke select on table public.photos from anon, authenticated;
grant select (id, plant_id, file, caption, sort_order) on table public.photos to anon, authenticated;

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

revoke all on table public.photo_spots from public;
grant select on table public.photo_spots to anon, authenticated;
