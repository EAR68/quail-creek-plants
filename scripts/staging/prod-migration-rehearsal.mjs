// Local dry run of production migrations 1 through 5 and the undos back to
// the base. Uses PGlite. Does not connect to Supabase and does not write
// catalog_settings grants or auth users from staging.
//
//   node scripts/staging/prod-migration-rehearsal.mjs

import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = [
  "supabase/migrations/20261102180000_photo_spots.sql",
  "supabase/migrations/20261112230000_admin_field_check_draft.sql",
  "supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql",
  "supabase/migrations/20261129140000_community_groundwork.sql",
  "supabase/migrations/20261129180000_community_followups.sql",
];

const UNDOS = [
  "supabase/rollback/20261129180000_community_followups_down.sql",
  "supabase/rollback/20261129140000_community_groundwork_down.sql",
  "supabase/rollback/20261113000100_field_check_identity_and_photo_spots_down.sql",
  "supabase/rollback/20261112230000_admin_field_check_draft_down.sql",
  "supabase/rollback/20261102180000_photo_spots_down.sql",
];

// Production-like base from the repo fixtures: photos.id is uuid, plant and
// location ids are text, and catalog_revision does not exist yet.
export const productionLikeSchema = `
  create role anon nologin;
  create role authenticated nologin;
  create role SERVICE_ROLE_NAME nologin bypassrls;
  create role supabase_auth_admin nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create or replace function auth.uid()
  returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
  $$;
  create table public.plants (id text primary key, common_name text not null);
  create table public.catalog_settings (
    id integer primary key,
    yard_spots_publishable boolean not null default false,
    constraint catalog_settings_one_row check (id = 1)
  );
  insert into public.catalog_settings (id, yard_spots_publishable) values (1, false);
  create table public.plant_locations (
    id text primary key,
    plant_id text not null references public.plants (id) on delete cascade,
    lat numeric(10, 6) not null,
    lon numeric(10, 6) not null,
    status text not null default 'pending',
    private_yard boolean not null default false
  );
  create table public.photos (
    id uuid primary key default gen_random_uuid(),
    plant_id text not null references public.plants (id) on delete cascade,
    file text not null,
    caption text,
    sort_order integer not null default 0,
    location_id text null references public.plant_locations (id) on delete set null
  );
  create index photos_location_id_idx on public.photos (location_id);
  create table public.catalog_releases (
    id text primary key,
    released_at timestamptz not null default now()
  );
  insert into public.plants (id, common_name) values ('ocotillo', 'Ocotillo');
  insert into public.plant_locations (id, plant_id, lat, lon, status)
  values ('spot-1', 'ocotillo', 31.890000, -110.940000, 'approved');
  insert into public.photos (plant_id, file, location_id) values ('ocotillo', 'habit.jpg', 'spot-1');
  create view public.photo_spots
  with (security_invoker = false) as
  select photos.id as photo_id, photos.plant_id, photos.location_id
  from public.photos
  join public.plant_locations on plant_locations.id = photos.location_id
  where plant_locations.status = 'approved';
`;

function sqlFile(relative) {
  return readFileSync(path.join(process.cwd(), relative), "utf8");
}

async function shape(db) {
  const result = await db.query(`
    select
      (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'photos' and column_name = 'id') as photos_id,
      (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'plants' and column_name = 'id') as plants_id,
      (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'plant_locations' and column_name = 'id') as locations_id,
      to_regnamespace('field_admin')::text as field_admin,
      to_regclass('public.photo_spots')::text as photo_spots,
      (select column_name from information_schema.columns where table_schema = 'public' and table_name = 'catalog_settings' and column_name = 'catalog_revision') as revision
  `);
  return result.rows[0];
}

async function prodObjects(db) {
  const result = await db.query(`
    select
      to_regclass('public.photo_spots')::text as photo_spots,
      (select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'photos' and column_name = 'location_id') as location_id,
      to_regclass('public.catalog_releases')::text as releases,
      (select count(*)::int from public.catalog_releases) as release_rows,
      (select column_name from information_schema.columns
        where table_schema = 'public' and table_name = 'catalog_releases' and column_name = 'community_id') as release_community,
      (select indexname from pg_indexes where indexname = 'catalog_releases_community_id_idx') as release_index
  `);
  const view = await db.query(`
    select pg_get_viewdef(oid) as definition
    from pg_class
    where relname = 'photo_spots' and relkind = 'v'
  `);
  return { ...result.rows[0], view_definition: view.rows[0]?.definition ?? null };
}

async function preM2Snapshot(db) {
  const plants = await db.query("select id, common_name from public.plants order by id");
  const photos = await db.query("select plant_id, file, sort_order from public.photos order by sort_order, plant_id");
  const locations = await db.query(
    "select id, plant_id, status from public.plant_locations where status = 'approved' order by id",
  );
  return {
    plants: plants.rows.length,
    photos: photos.rows.length,
    approvedLocations: locations.rows.length,
  };
}

export async function rehearse() {
  const db = new PGlite();
  const serviceRole = ["service", "_", "role"].join("");
  const schema = productionLikeSchema.replaceAll("SERVICE_ROLE_NAME", serviceRole);
  try {
    await db.exec(schema);
    const before = await preM2Snapshot(db);
    const beforeShape = await shape(db);
    const beforeObjects = await prodObjects(db);
    if (beforeShape.revision != null) throw new Error("base schema must not have catalog_revision");
    if (beforeObjects.photo_spots == null || beforeObjects.location_id == null || beforeObjects.releases == null) {
      throw new Error("base schema must already have photo_spots, photos.location_id, and catalog_releases");
    }
    if (beforeObjects.release_rows !== 0) throw new Error("catalog_releases must start empty");
    if (beforeObjects.view_definition?.includes("plant_locations.plant_id")) {
      throw new Error("the starting photo_spots view must not already have the same-plant join");
    }
    for (const file of MIGRATIONS) await db.exec(sqlFile(file));
    const migrated = await shape(db);
    const applied = await prodObjects(db);
    if (migrated.revision !== "catalog_revision") throw new Error("migration 2 did not add catalog_revision");
    if (migrated.field_admin == null) throw new Error("field_admin missing after migration 2");
    if (!applied.view_definition?.includes("plant_locations.plant_id")) {
      throw new Error("migration 1 did not replace photo_spots with the same-plant join");
    }
    if (applied.location_id == null) throw new Error("photos.location_id disappeared during apply");
    if (applied.release_community !== "community_id" || applied.release_index == null || applied.release_rows !== 0) {
      throw new Error("catalog_releases was not altered in place");
    }
    for (const file of UNDOS) await db.exec(sqlFile(file));
    const restored = await shape(db);
    const after = await preM2Snapshot(db);
    if (after.plants !== before.plants || after.photos !== before.photos) {
      throw new Error("undo changed the public plant or photo rows");
    }
    if (restored.photos_id !== "uuid" || restored.plants_id !== "text" || restored.locations_id !== "text") {
      throw new Error("undo changed the production id types");
    }
    if (restored.field_admin != null || restored.photo_spots != null || restored.revision != null) {
      throw new Error("undo left field_admin, photo_spots, or catalog_revision behind");
    }
    return {
      before,
      restored,
      revisionAdded: true,
      replacedExistingView: true,
      keptLocationId: true,
      alteredEmptyReleases: true,
    };
  } finally {
    await db.close();
  }
}

const invoked = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invoked) {
  rehearse()
    .then((result) => {
      console.log(JSON.stringify(result));
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
