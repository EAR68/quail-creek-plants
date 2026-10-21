-- Phase 1 catalog tables. This file does not connect to the internet
-- and does not create a Supabase account.
--
-- Public readers (the anon and authenticated roles) may see plant text,
-- photos, and approved spots.
-- They cannot see pending spots.
-- They cannot see a private note, owner_ok_at, owner_ok_by, or the
-- created and updated times of a spot.
-- A private yard is a label. The public role can read its exact
-- coordinates, and publish can write them into the public file, once
-- it is approved and owner_ok_at is set, and only when
-- yard_spots_publishable is true. That flag starts false.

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
  id text primary key default gen_random_uuid()::text,
  plant_id text not null references plants (id) on delete cascade,
  lat numeric(10, 6) not null,
  lon numeric(10, 6) not null,
  accuracy text,
  recorded_on date,
  public_note text,
  private_note text,
  path_name text,
  path_name_note text,
  status text not null default 'pending',
  private_yard boolean not null default false,
  species_unconfirmed boolean not null default false,
  owner_ok_at timestamptz,
  owner_ok_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plant_id, lat, lon),
  constraint location_status check (status in ('pending', 'approved')),
  constraint location_lat check (lat between -90 and 90),
  constraint location_lon check (lon between -180 and 180),
  constraint location_owner_ok check (
    private_yard = false
    or status <> 'approved'
    or owner_ok_at is not null
  ),
  constraint owner_ok_by_present check (
    owner_ok_at is null
    or length(btrim(coalesce(owner_ok_by, ''))) > 0
  )
);

create function plant_locations_guard() returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and (new.lat is distinct from old.lat or new.lon is distinct from old.lon) then
    new.owner_ok_at := null;
    new.owner_ok_by := null;
    if old.status = 'approved' then
      new.status := 'pending';
    end if;
  end if;
  if new.owner_ok_at is not null and new.owner_ok_at > now() then
    raise exception 'owner_ok_at must not be in the future';
  end if;
  return new;
end;
$$;

create trigger plant_locations_guard
  before insert or update on plant_locations
  for each row
  execute function plant_locations_guard();

revoke all on function plant_locations_guard() from public, anon, authenticated;

create table catalog_settings (
  id integer primary key default 1,
  yard_spots_publishable boolean not null default false,
  constraint catalog_settings_one_row check (id = 1)
);

insert into catalog_settings (id, yard_spots_publishable) values (1, false);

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

comment on table plants is 'One row per plant: names, description, care notes, and the other text from the catalog.';
comment on table photos is 'One row per photo. The file name matches the picture in the catalog.';
comment on table plant_locations is 'One row per spot. Pending rows stay hidden. An approved private yard can be published at its exact coordinates only when yard_spots_publishable is true.';
comment on table catalog_releases is 'One row each time a public catalog is published, so an earlier version can be found again.';
comment on column plant_locations.lat is 'Exact latitude. Approved spots, including private yards, are published at this point.';
comment on column plant_locations.lon is 'Exact longitude. Approved spots, including private yards, are published at this point.';
comment on column plant_locations.public_note is 'Location line shown on the plant page, such as the neighborhood and how the point was averaged. Published in plants.json as note.';
comment on column plant_locations.private_note is 'Private spot note. Not part of the public file, and not readable by the public role.';
comment on column plant_locations.species_unconfirmed is 'True when the species name still needs a check. Published so the app can show it later.';
comment on column plant_locations.status is 'pending stays private until it is approved. Only approved spots can be published.';
comment on column plant_locations.private_yard is $yard$True when the plant is in a private yard. This is a label. It does not move the coordinates.

This shares the exact spot

Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.

Only continue if it's your yard, or the owner said it's okay.$yard$;
comment on column plant_locations.owner_ok_at is $yard$Set when someone has agreed that this private yard can be shown at its exact spot. An approved private yard requires this.

This shares the exact spot

Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.

Only continue if it's your yard, or the owner said it's okay.$yard$;
comment on column plant_locations.owner_ok_by is 'Who agreed. Never publish this, and do not grant it to the public role.';
comment on column catalog_settings.yard_spots_publishable is 'When false, the public role cannot read private-yard spots, and publish leaves them out of plants.json. Leave this false until the app shows the private-yard chip.';

alter table plants enable row level security;
alter table photos enable row level security;
alter table plant_locations enable row level security;
alter table catalog_releases enable row level security;
alter table catalog_settings enable row level security;

create policy plants_public_read on plants
  for select to anon, authenticated
  using (true);

create policy photos_public_read on photos
  for select to anon, authenticated
  using (true);

create policy catalog_settings_public_flag on catalog_settings
  for select to anon, authenticated
  using (true);

create policy locations_public_exact on plant_locations
  for select to anon, authenticated
  using (
    status = 'approved'
    and (
      private_yard = false
      or coalesce((select yard_spots_publishable from catalog_settings), false)
    )
  );

grant usage on schema public to anon, authenticated, service_role;
revoke all on table plants, photos, plant_locations, catalog_releases, catalog_settings from public;
revoke all on plants, photos, plant_locations, catalog_releases, catalog_settings from anon, authenticated;
grant select on plants, photos to anon, authenticated;
grant select (
  id, plant_id, lat, lon, accuracy, recorded_on, path_name, path_name_note,
  status, private_yard, species_unconfirmed, public_note
) on plant_locations to anon, authenticated;
grant select (yard_spots_publishable) on catalog_settings to anon, authenticated;
grant select, insert, update, delete on plants, photos, plant_locations, catalog_releases, catalog_settings to service_role;
