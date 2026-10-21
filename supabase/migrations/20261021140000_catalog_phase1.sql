-- Phase 1 catalog tables. This file does not connect to the internet
-- and does not create a Supabase account.
--
-- Public readers (the anon and authenticated roles) may see plant text,
-- photos, and approved path or common-area spots.
-- They cannot see pending spots, and they cannot see any private-yard row,
-- so exact yard coordinates never leave through the public role.
-- A blurred yard point is stored and reused when a spot is hidden and shown again.
-- Moving the exact latitude or longitude picks a new point.
-- The point is a random distance from 50 meters to the maximum, which is 100 meters
-- until the owner chooses another maximum. It is never the exact spot.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

-- Maximum blur distance in meters. The stored point is somewhere from half of
-- this value up to this value. 100 is a stand-in until the owner chooses.
-- Changing it later does not move points that are already stored.
create or replace function catalog_blur_radius_m()
returns numeric
language sql
immutable
as $$
  select 100::numeric;
$$;

create or replace function catalog_meters_between(
  lat1 numeric, lon1 numeric, lat2 numeric, lon2 numeric
) returns numeric
language sql
immutable
as $$
  select (
    2 * 6371000 * asin(least(1::double precision, sqrt(
      power(sin(radians((lat2 - lat1)::double precision) / 2), 2)
      + cos(radians(lat1::double precision)) * cos(radians(lat2::double precision))
        * power(sin(radians((lon2 - lon1)::double precision) / 2), 2)
    )))
  )::numeric;
$$;

create or replace function plant_locations_before_write()
returns trigger
language plpgsql
as $$
declare
  max_m numeric := catalog_blur_radius_m();
  min_m numeric := max_m / 2;
  distance_m numeric;
  bearing double precision;
  delta double precision;
  lat1 double precision;
  lon1 double precision;
  lat2 double precision;
  lon2 double precision;
  placed_m numeric;
  attempt integer;
begin
  if new.private_yard is true and new.private_display is null then
    new.private_display := 'hide';
  end if;

  if new.private_yard is not true then
    new.private_yard := false;
    new.private_display := null;
    new.blurred_lat := null;
    new.blurred_lon := null;
    new.blur_radius_m := null;
    return new;
  end if;

  -- A new exact spot needs a new approximate point. Hiding the spot does not.
  if tg_op = 'UPDATE' and (new.lat is distinct from old.lat or new.lon is distinct from old.lon) then
    new.blurred_lat := null;
    new.blurred_lon := null;
    new.blur_radius_m := null;
  end if;

  if new.private_display = 'hide' then
    return new;
  end if;

  if new.private_display = 'blur' and (new.blurred_lat is null) <> (new.blurred_lon is null) then
    raise exception 'A blurred spot needs both blurred_lat and blurred_lon';
  end if;

  if new.private_display = 'blur' and new.blurred_lat is not null then
    placed_m := catalog_meters_between(new.lat, new.lon, new.blurred_lat, new.blurred_lon);
    if placed_m < min_m then
      raise exception 'The blurred point must be at least % meters from the exact spot', to_char(min_m, 'FM999990');
    end if;
    if placed_m > max_m then
      raise exception 'The blurred point must be at most % meters from the exact spot', to_char(max_m, 'FM999990');
    end if;
    new.blur_radius_m := placed_m;
    return new;
  end if;

  if new.private_display = 'blur' then
    for attempt in 1..8 loop
      distance_m := min_m + floor(random() * (max_m - min_m + 1));
      bearing := random() * 2 * pi();
      delta := distance_m::double precision / 6371000;
      lat1 := radians(new.lat::double precision);
      lon1 := radians(new.lon::double precision);
      lat2 := asin(sin(lat1) * cos(delta) + cos(lat1) * sin(delta) * cos(bearing));
      lon2 := lon1 + atan2(
        sin(bearing) * sin(delta) * cos(lat1),
        cos(delta) - sin(lat1) * sin(lat2)
      );
      new.blurred_lat := round(degrees(lat2)::numeric, 6);
      new.blurred_lon := round(degrees(lon2)::numeric, 6);
      new.blur_radius_m := distance_m;
      placed_m := catalog_meters_between(new.lat, new.lon, new.blurred_lat, new.blurred_lon);
      exit when placed_m >= min_m and placed_m <= max_m;
    end loop;
    if catalog_meters_between(new.lat, new.lon, new.blurred_lat, new.blurred_lon) < min_m then
      raise exception 'The blurred point must be at least % meters from the exact spot', to_char(min_m, 'FM999990');
    end if;
  end if;

  return new;
end;
$$;

create table plants (
  id text primary key,
  common_name text not null,
  other_names text[] not null default '{}',
  scientific_name text,
  family text,
  native_status text,
  id_confidence text,
  id_notes text,
  bloom_season text,
  wildlife_value text,
  care_notes text,
  safety_notes text,
  fun_facts text[] not null default '{}',
  daily_facts text[] not null default '{}',
  description text,
  invasive_notes text,
  edibility_people text,
  toxicity_people text,
  toxicity_dogs text,
  seasonal_calendar text,
  life_cycle text,
  uses_human text,
  uses_wildlife text,
  history text,
  sources jsonb not null default '[]'::jsonb,
  category text,
  life_cycle_type text,
  summary text,
  caution text,
  look_closer jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  plant_id text not null references plants (id) on delete cascade,
  file text not null,
  caption text not null default '',
  sort_order integer not null,
  unique (plant_id, file)
);

create table plant_locations (
  id uuid primary key default gen_random_uuid(),
  plant_id text not null references plants (id) on delete cascade,
  lat numeric(10, 6) not null,
  lon numeric(10, 6) not null,
  accuracy text,
  recorded_on date,
  note text,
  path_name text,
  path_name_note text,
  status text not null default 'pending',
  private_yard boolean not null default false,
  private_display text,
  blurred_lat numeric(10, 6),
  blurred_lon numeric(10, 6),
  blur_radius_m numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plant_id, lat, lon),
  constraint location_status check (status in ('pending', 'approved')),
  constraint location_lat check (lat between -90 and 90),
  constraint location_lon check (lon between -180 and 180),
  constraint location_private_display check (
    (private_yard = false and private_display is null)
    or (private_yard = true and private_display in ('blur', 'hide'))
  ),
  constraint location_blurred_pair check (
    (blurred_lat is null and blurred_lon is null)
    or (blurred_lat is not null and blurred_lon is not null)
  ),
  constraint location_blur_present check (
    private_display is distinct from 'blur'
    or (blurred_lat is not null and blurred_lon is not null)
  )
);

create table catalog_releases (
  version integer primary key,
  published_at timestamptz not null,
  published_by text not null,
  plants_sha256 text not null,
  manifest_sha256 text not null,
  plant_count integer not null,
  photo_count integer not null,
  location_count integer not null,
  created_at timestamptz not null default now(),
  constraint catalog_release_version check (version > 0),
  constraint catalog_release_publisher check (length(trim(published_by)) > 0)
);

create index photos_plant_id_idx on photos (plant_id);
create index plant_locations_plant_id_idx on plant_locations (plant_id);
create index plant_locations_status_idx on plant_locations (status);

create trigger plant_locations_store_blur
  before insert or update on plant_locations
  for each row
  execute function plant_locations_before_write();

comment on table plants is 'One row per plant: names, description, care notes, and the other text from the catalog.';
comment on table photos is 'One row per photo. The file name matches the picture in the catalog.';
comment on table plant_locations is 'One row per spot. Exact coordinates stay here. Pending rows and private-yard rows are hidden from the public role.';
comment on table catalog_releases is 'One row each time a public catalog is published, so an earlier version can be found again.';
comment on column plant_locations.lat is 'Exact latitude. Do not put this in a public file for a private yard.';
comment on column plant_locations.lon is 'Exact longitude. Do not put this in a public file for a private yard.';
comment on column plant_locations.status is 'pending stays private until it is approved. Only approved spots can be published.';
comment on column plant_locations.private_yard is 'True for a resident yard. False for a path or common area, which is published exactly.';
comment on column plant_locations.private_display is 'blur or hide for a private yard. If a yard has no choice, it is hidden.';
comment on column plant_locations.blurred_lat is 'Approximate latitude. Kept while the spot is hidden. Recomputed only when the exact spot moves.';
comment on column plant_locations.blurred_lon is 'Approximate longitude. Kept while the spot is hidden. Recomputed only when the exact spot moves.';
comment on column plant_locations.blur_radius_m is 'Meters from the exact spot to the stored approximate point, between half the maximum and the maximum.';

alter table plants enable row level security;
alter table photos enable row level security;
alter table plant_locations enable row level security;
alter table catalog_releases enable row level security;

create policy plants_public_read on plants
  for select to anon, authenticated
  using (true);

create policy photos_public_read on photos
  for select to anon, authenticated
  using (true);

create policy locations_public_exact on plant_locations
  for select to anon, authenticated
  using (status = 'approved' and private_yard = false);

grant usage on schema public to anon, authenticated, service_role;
revoke all on table plants, photos, plant_locations, catalog_releases from public;
revoke all on plants, photos, plant_locations, catalog_releases from anon, authenticated;
grant select on plants, photos, plant_locations to anon, authenticated;
grant select, insert, update, delete on plants, photos, plant_locations, catalog_releases to service_role;

revoke all on function catalog_blur_radius_m() from public, anon, authenticated;
revoke all on function catalog_meters_between(numeric, numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function plant_locations_before_write() from public, anon, authenticated;
grant execute on function catalog_blur_radius_m() to service_role;
grant execute on function catalog_meters_between(numeric, numeric, numeric, numeric) to service_role;
grant execute on function plant_locations_before_write() to service_role;
