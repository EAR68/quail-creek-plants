import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LOCATION_COLUMNS, PHOTO_COLUMNS, PHOTO_SPOT_COLUMNS, PLANT_COLUMNS } from "@/services/remoteCatalog";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const NEIGHBOR = "22222222-2222-4222-8222-222222222222";
const MOVE_A = "33333333-3333-4333-8333-333333333333";
const MOVE_B = "44444444-4444-4444-8444-444444444444";
const PHOTO_MATCH = "aaaa1111-1111-4111-8111-111111111111";
const PHOTO_MISMATCH = "aaaa2222-2222-4222-8222-222222222222";
const PHOTO_ONE = "aaaa3333-3333-4333-8333-333333333333";
const PHOTO_MESA = "aaaa4444-4444-4444-8444-444444444444";
const PHOTO_MESA_EXTRA = "aaaa5555-5555-4555-8555-555555555555";
const PHOTO_PENDING = "aaaa6666-6666-4666-8666-666666666666";

let db: PGlite;

async function applyFile(relative: string) {
  const sql = readFileSync(path.join(process.cwd(), relative), "utf8");
  await db.exec(sql);
}

async function expectDenied(sql: string, role: "anon" | "authenticated", uid?: string) {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    if (uid) await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`);
    await expect(db.query(sql)).rejects.toThrow(/permission denied|not_admin/i);
  } finally {
    await db.exec("rollback");
  }
}

async function asAdmin<T>(sql: string): Promise<T[]> {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.exec(`select set_config('request.jwt.claim.sub', '${ADMIN}', true)`);
    const result = await db.query<T>(sql);
    await db.exec("commit");
    return result.rows;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

describe("field check database", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role supabase_auth_admin nologin;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text
      );
      create or replace function auth.uid()
      returns uuid
      language sql
      stable
      as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create table public.plants (
        id text primary key,
        common_name text not null
      );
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
        private_yard boolean not null default false,
        owner_ok_at timestamptz,
        owner_ok_by text,
        updated_at timestamptz not null default now(),
        constraint location_lat check (lat >= -90 and lat <= 90),
        constraint location_lon check (lon >= -180 and lon <= 180),
        constraint location_status check (status = any (array['pending', 'approved'])),
        constraint location_owner_ok check (
          private_yard = false or status <> 'approved' or owner_ok_at is not null
        ),
        constraint owner_ok_by_present check (
          owner_ok_at is null or length(btrim(coalesce(owner_ok_by, ''))) > 0
        ),
        constraint plant_locations_plant_id_lat_lon_key unique (plant_id, lat, lon)
      );
      create table public.photos (
        id uuid primary key default gen_random_uuid(),
        plant_id text not null references public.plants (id) on delete cascade,
        file text not null,
        caption text,
        sort_order integer not null default 0,
        unique (plant_id, file)
      );
      create or replace function public.plant_locations_guard()
      returns trigger
      language plpgsql
      set search_path to 'public'
      as $fn$
      begin
        if tg_op = 'UPDATE'
           and (new.lat is distinct from old.lat or new.lon is distinct from old.lon) then
          new.owner_ok_at := null;
          new.owner_ok_by := null;
          if old.status = 'approved' then
            new.status := 'pending';
          end if;
        end if;
        return new;
      end;
      $fn$;
      create trigger plant_locations_guard
        before insert or update on public.plant_locations
        for each row execute function public.plant_locations_guard();
      alter default privileges for role postgres in schema public
        grant truncate, references, trigger on tables to anon, authenticated;
    `);
    await applyFile("supabase/migrations/20261102180000_photo_spots.sql");
    await applyFile("supabase/migrations/20261112230000_admin_field_check_draft.sql");
    await applyFile("supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql");
    await db.exec(`
      insert into public.plants (id, common_name) values ('ocotillo', 'Ocotillo');
      insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard)
      values
        ('spot-1', 'ocotillo', 31.890000, -110.940000, 'approved', false),
        ('spot-2', 'ocotillo', 31.891000, -110.940000, 'approved', false);
      insert into public.plant_locations (
        id, plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by
      ) values (
        'spot-yard', 'ocotillo', 31.892000, -110.941000, 'approved', true, '2026-11-01T12:00:00Z', 'Pat'
      );
      insert into auth.users (id, email) values
        ('${ADMIN}', 'admin@example.com'),
        ('${NEIGHBOR}', 'neighbor@example.com');
      insert into field_admin.admin_emails (email, display_name)
      values ('admin@example.com', 'Pat');
    `);
    await applyFile("supabase/migrations/20261129140000_community_groundwork.sql");
  });

  afterAll(async () => {
    await db?.close();
  });

  it("lets anon neither call the wrappers nor read the audit", async () => {
    await expectDenied(
      `select public.admin_move_spot('spot-1', 31.8901, -110.94, 31.89, -110.94, '${MOVE_A}', 'arrows', false)`,
      "anon",
    );
    await expectDenied("select * from field_admin.location_audit", "anon");
  });

  it("lets a signed-in non-admin neither move a pin nor read the audit", async () => {
    await expectDenied(
      `select public.admin_move_spot('spot-1', 31.8901, -110.94, 31.89, -110.94, '${MOVE_A}', 'arrows', false)`,
      "authenticated",
      NEIGHBOR,
    );
    await expectDenied("select * from field_admin.location_audit", "authenticated", NEIGHBOR);
  });

  it("moves a pin once for a repeated request id and refuses a stale origin", async () => {
    const moved = await asAdmin<{ admin_move_spot: { revision: number; lat: number } }>(
      `select public.admin_move_spot(
        'spot-1', 31.890100, -110.940000, 31.890000, -110.940000, '${MOVE_A}', 'arrows', false
      ) as admin_move_spot`,
    );
    const again = await asAdmin<{ admin_move_spot: { replayed: boolean; revision: number } }>(
      `select public.admin_move_spot(
        'spot-1', 31.890100, -110.940000, 31.890000, -110.940000, '${MOVE_A}', 'arrows', false
      ) as admin_move_spot`,
    );
    expect(again[0]?.admin_move_spot.replayed).toBe(true);
    expect(again[0]?.admin_move_spot.revision).toBe(moved[0]?.admin_move_spot.revision);
    const audits = await db.query<{ count: string }>(
      `select count(*)::text as count from field_admin.location_audit where client_request_id = '${MOVE_A}'`,
    );
    expect(audits.rows[0]?.count).toBe("1");

    await expect(
      asAdmin(
        `select public.admin_move_spot(
          'spot-1', 31.890200, -110.940000, 31.890000, -110.940000, '${MOVE_B}', 'drag', false
        )`,
      ),
    ).rejects.toThrow(/spot_changed/);
    const spot = await db.query<{ lat: string }>(`select lat::text as lat from public.plant_locations where id = 'spot-1'`);
    expect(spot.rows[0]?.lat).toBe("31.890100");
  });

  it("rejects a coordinate outside the bounds and a duplicate plant point", async () => {
    await expect(
      asAdmin(
        `select public.admin_move_spot(
          'spot-1', 91, -110.94, 31.890100, -110.940000, '55555555-5555-4555-8555-555555555555', 'arrows', true
        )`,
      ),
    ).rejects.toThrow(/bad_coordinate/);
    await expect(
      asAdmin(
        `select public.admin_move_spot(
          'spot-1', 31.891000, -110.940000, 31.890100, -110.940000, '66666666-6666-4666-8666-666666666666', 'gps', true
        )`,
      ),
    ).rejects.toThrow(/same_plant_overlap/);
  });

  it("keeps a yard spot approved and keeps owner consent", async () => {
    await db.exec("update public.catalog_settings set yard_spots_publishable = true where id = 1");
    const before = await db.query<{ owner_ok_at: string; owner_ok_by: string; status: string }>(
      `select status, owner_ok_by, owner_ok_at::text as owner_ok_at
       from public.plant_locations where id = 'spot-yard'`,
    );
    await asAdmin(
      `select public.admin_move_spot(
        'spot-yard', 31.892100, -110.941000, 31.892000, -110.941000,
        '77777777-7777-4777-8777-777777777777', 'arrows', false
      )`,
    );
    const after = await db.query<{ owner_ok_at: string; owner_ok_by: string; status: string; lat: string }>(
      `select status, owner_ok_by, owner_ok_at::text as owner_ok_at, lat::text as lat
       from public.plant_locations where id = 'spot-yard'`,
    );
    expect(after.rows[0]).toMatchObject({
      status: "approved",
      owner_ok_by: before.rows[0]?.owner_ok_by,
      owner_ok_at: before.rows[0]?.owner_ok_at,
    });
    expect(after.rows[0]?.lat).toBe("31.892100");
    await db.exec("update public.catalog_settings set yard_spots_publishable = false where id = 1");
  });

  it("undoes the admin move and restores the previous point", async () => {
    await asAdmin(
      `select public.admin_undo_spot('spot-1', '88888888-8888-4888-8888-888888888888', '${MOVE_A}')`,
    );
    const spot = await db.query<{ lat: string }>(`select lat::text as lat from public.plant_locations where id = 'spot-1'`);
    expect(spot.rows[0]?.lat).toBe("31.890000");
    const named = await asAdmin<{ last_checked_by: string }>(
      `select last_checked_by from public.admin_spot_checks(array['spot-1'])`,
    );
    expect(named[0]?.last_checked_by).toBe("Pat");
    expect(JSON.stringify(named)).not.toContain("@");
  });

  it("tells an admin who they are, and a non-admin that they are not", async () => {
    await expectDenied("select public.admin_am_i_admin()", "anon");

    const neighbor = await asUser<{ who: { admin?: boolean } }>(
      NEIGHBOR,
      "select public.admin_am_i_admin() as who",
    );
    expect(neighbor[0]?.who.admin).toBe(false);

    const admin = await asUser<{ who: { admin?: boolean; display_name?: string } }>(
      ADMIN,
      "select public.admin_am_i_admin() as who",
    );
    expect(admin[0]?.who).toMatchObject({ admin: true, display_name: "Pat" });
  });

  it("uses Team member when an admin has no display name", async () => {
    await db.exec("begin");
    try {
      await db.exec(`update field_admin.admins set display_name = '' where user_id = '${ADMIN}'`);
      await db.exec("set local role authenticated");
      await db.exec(`select set_config('request.jwt.claim.sub', '${ADMIN}', true)`);
      const result = await db.query<{ who: { display_name?: string } }>("select public.admin_am_i_admin() as who");
      expect(result.rows[0]?.who.display_name).toBe("Team member");
    } finally {
      await db.exec("rollback");
    }
  });

  it("lets the public read photo spot links and nothing else", async () => {
    const grants = await db.query<{ grantee: string; privilege_type: string }>(`
      select grantee, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and table_name = 'photo_spots'
        and grantee in ('anon', 'authenticated')
      order by grantee, privilege_type
    `);
    expect(grants.rows).toEqual([
      { grantee: "anon", privilege_type: "SELECT" },
      { grantee: "authenticated", privilege_type: "SELECT" },
    ]);
  });

  it("hides a photo whose plant does not match the spot", async () => {
    await db.exec(`
      insert into public.plants (id, common_name) values ('saguaro', 'Saguaro');
      insert into public.photos (id, plant_id, file, caption, sort_order, location_id)
      values
        ('${PHOTO_MATCH}', 'ocotillo', 'ocotillo.jpg', 'Match', 1, 'spot-1'),
        ('${PHOTO_MISMATCH}', 'saguaro', 'saguaro.jpg', 'Mismatch', 1, 'spot-1');
    `);
    const rows = await db.query<{ photo_id: string }>(
      `select photo_id from public.photo_spots where photo_id in ('${PHOTO_MATCH}', '${PHOTO_MISMATCH}') order by photo_id`,
    );
    expect(rows.rows.map((row) => row.photo_id)).toEqual([PHOTO_MATCH]);
  });

  it("clears the approval bypass before the move function returns", async () => {
    await db.exec("begin");
    try {
      await db.exec(`
        insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
        values ('spot-flag', 'ocotillo', 31.893000, -110.942000, 'approved', true, '2026-11-01T12:00:00Z', 'Pat');
      `);
      await db.exec("update public.catalog_settings set yard_spots_publishable = true where id = 1");
      await db.exec("set local role authenticated");
      await db.exec(`select set_config('request.jwt.claim.sub', '${ADMIN}', true)`);
      await db.query(`
        select public.admin_move_spot(
          'spot-flag', 31.893100, -110.942000, 31.893000, -110.942000,
          '99999999-9999-4999-8999-999999999999', 'arrows', false
        )
      `);
      const flag = await db.query<{ flag: string | null }>(
        "select current_setting('field_admin.preserve_approval', true) as flag",
      );
      expect(flag.rows[0]?.flag === "on").toBe(false);
      await db.exec("reset role");
      await db.exec("update public.plant_locations set lat = 31.893200 where id = 'spot-flag'");
      const status = await db.query<{ status: string }>("select status from public.plant_locations where id = 'spot-flag'");
      expect(status.rows[0]?.status).toBe("pending");
    } finally {
      await db.exec("rollback");
    }
  });
});

const OTHER_ADMIN = "55555555-5555-4555-8555-555555555555";
const OTHER_MOVE = "66666666-6666-4666-8666-666666666666";

describe("community groundwork", () => {
  let ground: PGlite;
  let beforeReads: Record<string, unknown[]>;

  beforeAll(async () => {
    ground = new PGlite();
    const plantExtras = PLANT_COLUMNS.filter((column) => column !== "id" && column !== "common_name")
      .map((column) => `${column} text`)
      .join(",\n");
    await ground.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role supabase_auth_admin nologin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create or replace function auth.uid()
      returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create table public.plants (
        id text primary key,
        common_name text not null,
        ${plantExtras}
      );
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
        accuracy numeric,
        recorded_on text,
        path_name text,
        path_name_note text,
        status text not null default 'pending',
        private_yard boolean not null default false,
        species_unconfirmed boolean,
        public_note text,
        private_note text,
        owner_ok_at timestamptz,
        owner_ok_by text,
        updated_at timestamptz not null default now(),
        constraint location_status check (status = any (array['pending', 'approved'])),
        constraint plant_locations_plant_id_lat_lon_key unique (plant_id, lat, lon)
      );
      create table public.photos (
        id uuid primary key default gen_random_uuid(),
        plant_id text not null references public.plants (id) on delete cascade,
        file text not null,
        caption text,
        sort_order integer not null default 0,
        unique (plant_id, file)
      );
      create table public.catalog_releases (
        id text primary key,
        released_at timestamptz not null default now()
      );
      insert into public.catalog_releases (id) values ('release-1');
      create or replace function public.plant_locations_guard()
      returns trigger language plpgsql as $fn$
      begin
        return new;
      end;
      $fn$;
      create trigger plant_locations_guard
        before insert or update on public.plant_locations
        for each row execute function public.plant_locations_guard();
    `);
    await applyOn(ground, "supabase/migrations/20261102180000_photo_spots.sql");
    await applyOn(ground, "supabase/migrations/20261112230000_admin_field_check_draft.sql");
    await applyOn(ground, "supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql");
    await ground.exec(`
      alter table public.plants enable row level security;
      alter table public.photos enable row level security;
      alter table public.plant_locations enable row level security;
      grant select (${PLANT_COLUMNS.join(", ")}) on public.plants to anon, authenticated;
      grant select (${LOCATION_COLUMNS.join(", ")}) on public.plant_locations to anon, authenticated;
      grant select on table public.catalog_settings to anon, authenticated;
      create policy plants_public_read on public.plants for select to anon, authenticated using (true);
      create policy photos_public_read on public.photos for select to anon, authenticated using (true);
      create policy locations_public_exact on public.plant_locations for select to anon, authenticated
        using (
          status = 'approved'
          and (
            private_yard = false
            or coalesce((select yard_spots_publishable from public.catalog_settings where id = 1), false)
          )
        );
      insert into public.plants (id, common_name) values ('ocotillo', 'Ocotillo');
      insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard, private_note)
      values
        ('spot-1', 'ocotillo', 31.890000, -110.940000, 'approved', false, 'secret path'),
        ('spot-pending', 'ocotillo', 31.894000, -110.940000, 'pending', false, 'not yet');
      insert into public.plant_locations (
        id, plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by, private_note
      ) values (
        'spot-yard', 'ocotillo', 31.892000, -110.941000, 'approved', true, '2026-11-01T12:00:00Z', 'Pat', 'yard secret'
      );
      insert into public.photos (id, plant_id, file, caption, sort_order, location_id)
      values ('${PHOTO_ONE}', 'ocotillo', 'ocotillo.jpg', 'Habit', 1, 'spot-1');
      insert into auth.users (id, email) values ('${ADMIN}', 'admin@example.com'), ('${OTHER_ADMIN}', 'other@example.com');
      insert into field_admin.admin_emails (email, display_name) values ('admin@example.com', 'Pat');
    `);
    try {
      beforeReads = await anonCatalog(ground);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`anon catalog before migration failed: ${detail}`);
    }
    await applyOn(ground, "supabase/migrations/20261129140000_community_groundwork.sql");
    await applyOn(ground, "supabase/migrations/20261129180000_community_followups.sql");
  });

  afterAll(async () => {
    await ground?.close();
  });

  it("indexes catalog_releases.community_id when that table already exists", async () => {
    const rows = await ground.query<{ indexname: string }>(
      "select indexname from pg_indexes where indexname = 'catalog_releases_community_id_idx'",
    );
    expect(rows.rows.map((row) => row.indexname)).toEqual(["catalog_releases_community_id_idx"]);
  });

  it("gives existing rows the quail-creek community", async () => {
    const plants = await ground.query<{ community_id: string }>(
      "select community_id from public.plants where id = 'ocotillo'",
    );
    const spots = await ground.query<{ community_id: string }>(
      "select community_id from public.plant_locations where id = 'spot-1'",
    );
    const photos = await ground.query<{ community_id: string }>(
      `select community_id from public.photos where id = '${PHOTO_ONE}'`,
    );
    const releases = await ground.query<{ community_id: string }>(
      "select community_id from public.catalog_releases where id = 'release-1'",
    );
    expect(plants.rows[0]?.community_id).toBe("quail-creek");
    expect(spots.rows[0]?.community_id).toBe("quail-creek");
    expect(photos.rows[0]?.community_id).toBe("quail-creek");
    expect(releases.rows[0]?.community_id).toBe("quail-creek");
    const settings = await ground.query<{ count: string }>(
      "select count(*)::text as count from public.catalog_settings",
    );
    expect(settings.rows[0]?.count).toBe("1");
  });

  it("returns the same anon rows and columns as vc45 after the migration", async () => {
    expect(await anonCatalog(ground)).toEqual(beforeReads);
    const columns = await ground.query<{ column_name: string }>(`
      select column_name
      from information_schema.column_privileges
      where grantee = 'anon' and table_schema = 'public' and table_name = 'plants' and column_name = 'community_id'
    `);
    expect(columns.rows).toEqual([]);
  });

  it("keeps private fields and pending spots hidden from anon", async () => {
    await expect(asRole(ground, "anon", "select private_note from public.plant_locations")).rejects.toThrow(/permission denied/i);
    const ids = (await anonCatalog(ground)).plant_locations.map((row) => (row as { id: string }).id);
    expect(ids).toContain("spot-1");
    expect(ids).not.toContain("spot-pending");
    expect(ids).not.toContain("spot-yard");
  });

  it("hides another community from anon and from photo_spots", async () => {
    await ground.exec(`
      insert into public.communities (id, name) values ('mesa', 'Mesa');
      insert into public.plants (id, common_name, community_id) values ('mesa--cactus', 'Cactus', 'mesa');
      insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard, community_id)
      values ('mesa--spot', 'mesa--cactus', 33.400000, -111.800000, 'approved', false, 'mesa');
      insert into public.photos (id, plant_id, file, caption, sort_order, location_id, community_id)
      values ('${PHOTO_MESA}', 'mesa--cactus', 'cactus.jpg', 'Arm', 1, 'mesa--spot', 'mesa');
    `);
    const reads = await anonCatalog(ground);
    expect(reads.plants.map((row) => (row as { id: string }).id)).not.toContain("mesa--cactus");
    expect(reads.plant_locations.map((row) => (row as { id: string }).id)).not.toContain("mesa--spot");
    expect(reads.photos.map((row) => (row as { id: string }).id)).not.toContain(PHOTO_MESA);
    expect(reads.photo_spots.map((row) => (row as { photo_id: string }).photo_id)).not.toContain(PHOTO_MESA);
  });

  it("refuses a Quail Creek admin the other community's spot", async () => {
    await expect(
      asRole(
        ground,
        "authenticated",
        `select public.admin_move_spot('mesa--spot', 33.400100, -111.800000, 33.400000, -111.800000, '${OTHER_MOVE}', 'arrows', false)`,
        ADMIN,
      ),
    ).rejects.toThrow(/not_admin/);
    await expect(
      asRole(
        ground,
        "authenticated",
        `select public.admin_confirm_spot('mesa--spot', 33.400000, -111.800000, '${OTHER_MOVE}')`,
        ADMIN,
      ),
    ).rejects.toThrow(/not_admin/);
    await expect(
      asRole(
        ground,
        "authenticated",
        `select public.admin_undo_spot('mesa--spot', '${OTHER_MOVE}', '${MOVE_A}')`,
        ADMIN,
      ),
    ).rejects.toThrow(/not_admin/);
  });

  it("bumps the revision only for quail-creek", async () => {
    const before = await ground.query<{ catalog_revision: string }>(
      "select catalog_revision::text as catalog_revision from public.catalog_settings where id = 1",
    );
    await ground.query("select field_admin.bump_revision('mesa')");
    const held = await ground.query<{ catalog_revision: string }>(
      "select catalog_revision::text as catalog_revision from public.catalog_settings where id = 1",
    );
    expect(held.rows[0]?.catalog_revision).toBe(before.rows[0]?.catalog_revision);
    await ground.query("select field_admin.bump_revision()");
    const bumped = await ground.query<{ catalog_revision: string }>(
      "select catalog_revision::text as catalog_revision from public.catalog_settings where id = 1",
    );
    expect(Number(bumped.rows[0]?.catalog_revision)).toBe(Number(before.rows[0]?.catalog_revision) + 1);
  });

  it("rejects a cross-community link and an unprefixed id", async () => {
    await expect(
      ground.exec("insert into public.plants (id, common_name, community_id) values ('cactus', 'Cactus', 'mesa')"),
    ).rejects.toThrow(/plants_community_id_prefix|check/i);
    await expect(
      ground.exec(`
        insert into public.plant_locations (id, plant_id, lat, lon, status, community_id)
        values ('mesa--spot-foreign', 'ocotillo', 33.500000, -111.900000, 'approved', 'mesa')
      `),
    ).rejects.toThrow(/plant_locations_plant_community_fk|foreign key/i);
    const prefix = await ground.query<{ name: string }>(`
      select con.conname as name
      from pg_constraint as con
      join pg_class as rel on rel.oid = con.conrelid
      where rel.relname = 'photos' and con.conname = 'photos_community_id_prefix'
    `);
    expect(prefix.rows).toEqual([]);
    await ground.exec(`
      insert into public.photos (id, plant_id, file, caption, sort_order, location_id, community_id)
      values ('${PHOTO_MESA_EXTRA}', 'mesa--cactus', 'extra.jpg', 'Arm', 2, 'mesa--spot', 'mesa')
    `);
  });

  it("keeps a repeated request id idempotent", async () => {
    const first = await asRole<{ admin_move_spot: { replayed?: boolean; revision: number } }>(
      ground,
      "authenticated",
      `select public.admin_move_spot(
        'spot-1', 31.890100, -110.940000, 31.890000, -110.940000, '${MOVE_A}', 'arrows', false
      ) as admin_move_spot`,
      ADMIN,
      true,
    );
    const again = await asRole<{ admin_move_spot: { replayed?: boolean; revision: number } }>(
      ground,
      "authenticated",
      `select public.admin_move_spot(
        'spot-1', 31.890100, -110.940000, 31.890000, -110.940000, '${MOVE_A}', 'arrows', false
      ) as admin_move_spot`,
      ADMIN,
      true,
    );
    expect(again[0]?.admin_move_spot.replayed).toBe(true);
    expect(again[0]?.admin_move_spot.revision).toBe(first[0]?.admin_move_spot.revision);
  });

  it("restores the previous policies, view, and functions", async () => {
    await ground.exec(`
      delete from public.photos where id = '${PHOTO_MESA}';
      delete from public.plant_locations where id = 'mesa--spot';
      delete from public.plants where id = 'mesa--cactus';
    `);
    const revisionBefore = await ground.query<{ catalog_revision: string }>(
      "select catalog_revision::text as catalog_revision from public.catalog_settings where id = 1",
    );
    await applyOn(ground, "supabase/rollback/20261129180000_community_followups_down.sql");
    await applyOn(ground, "supabase/rollback/20261129140000_community_groundwork_down.sql");
    const plants = await ground.query<{ column_name: string }>(`
      select column_name from information_schema.columns
      where table_schema = 'public' and table_name = 'plants' and column_name = 'community_id'
    `);
    expect(plants.rows).toEqual([]);
    const communities = await ground.query<{ name: string | null }>(
      "select to_regclass('public.communities')::text as name",
    );
    expect(communities.rows[0]?.name).toBeNull();
    const policy = await ground.query<{ qual: string }>(`
      select pg_get_expr(pol.polqual, pol.polrelid) as qual
      from pg_policy as pol
      join pg_class as rel on rel.oid = pol.polrelid
      where rel.relname = 'plants'
    `);
    expect(policy.rows[0]?.qual).toBe("true");
    const view = await ground.query<{ def: string }>(
      "select pg_get_viewdef('public.photo_spots'::regclass, true) as def",
    );
    expect(view.rows[0]?.def ?? "").not.toContain("quail-creek");
    const signature = await ground.query<{ name: string }>(`
      select functions.oid::regprocedure::text as name
      from pg_proc as functions
      join pg_namespace as nsp on nsp.oid = functions.pronamespace
      where nsp.nspname = 'field_admin' and functions.proname = 'bump_revision'
    `);
    expect(signature.rows.map((row) => row.name)).toEqual(["field_admin.bump_revision()"]);
    const restored = await anonCatalog(ground);
    expect(restored.plants).toEqual(beforeReads.plants);
    expect(restored.photos).toEqual(beforeReads.photos);
    expect(restored.photo_spots).toEqual(beforeReads.photo_spots);
    const withoutLat = (rows: unknown[]) => rows.map((row) => {
      const copy = { ...(row as Record<string, unknown>) };
      delete copy.lat;
      return copy;
    });
    expect(withoutLat(restored.plant_locations)).toEqual(withoutLat(beforeReads.plant_locations));
    const revisionAfter = await ground.query<{ catalog_revision: string }>(
      "select catalog_revision::text as catalog_revision from public.catalog_settings where id = 1",
    );
    expect(revisionAfter.rows[0]?.catalog_revision).toBe(revisionBefore.rows[0]?.catalog_revision);
    await applyOn(ground, "supabase/rollback/20261129140000_community_groundwork_down.sql");
    const again = await ground.query<{ name: string | null }>(
      "select to_regclass('public.communities')::text as name",
    );
    expect(again.rows[0]?.name).toBeNull();
  });
});

const PHOTO_SPOT_MIGRATIONS = [
  "supabase/migrations/20261102180000_photo_spots.sql",
  "supabase/migrations/20261112230000_admin_field_check_draft.sql",
  "supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql",
  "supabase/migrations/20261129140000_community_groundwork.sql",
  "supabase/migrations/20261129180000_community_followups.sql",
] as const;

const COMMUNITY_FK_INDEXES = [
  "plants_community_id_idx",
  "plant_locations_community_id_idx",
  "plant_locations_plant_community_idx",
  "photos_community_id_idx",
  "photos_plant_community_idx",
  "photos_location_community_idx",
  "location_audit_community_id_idx",
  "admin_communities_community_id_idx",
] as const;

describe("photo_spots plant join across migrations", () => {
  it("keeps the plant_id join after each of migrations 1 through 5", async () => {
    const fresh = new PGlite();
    try {
      await fresh.exec(`
        create role anon nologin;
        create role authenticated nologin;
        create role service_role nologin bypassrls;
        create role supabase_auth_admin nologin;
        create schema auth;
        create table auth.users (
          id uuid primary key,
          email text
        );
        create or replace function auth.uid()
        returns uuid
        language sql
        stable
        as $$
          select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
        $$;
        grant usage on schema auth to anon, authenticated;
        grant execute on function auth.uid() to anon, authenticated;
        create table public.plants (
          id text primary key,
          common_name text not null
        );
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
          private_yard boolean not null default false,
          owner_ok_at timestamptz,
          owner_ok_by text,
          updated_at timestamptz not null default now(),
          constraint location_lat check (lat >= -90 and lat <= 90),
          constraint location_lon check (lon >= -180 and lon <= 180),
          constraint location_status check (status = any (array['pending', 'approved'])),
          constraint location_owner_ok check (
            private_yard = false or status <> 'approved' or owner_ok_at is not null
          ),
          constraint owner_ok_by_present check (
            owner_ok_at is null or length(btrim(coalesce(owner_ok_by, ''))) > 0
          ),
          constraint plant_locations_plant_id_lat_lon_key unique (plant_id, lat, lon)
        );
        create table public.photos (
          id uuid primary key default gen_random_uuid(),
          plant_id text not null references public.plants (id) on delete cascade,
          file text not null,
          caption text,
          sort_order integer not null default 0,
          unique (plant_id, file)
        );
        create or replace function public.plant_locations_guard()
        returns trigger
        language plpgsql
        set search_path to 'public'
        as $fn$
        begin
          if tg_op = 'UPDATE'
             and (new.lat is distinct from old.lat or new.lon is distinct from old.lon) then
            new.owner_ok_at := null;
            new.owner_ok_by := null;
            if old.status = 'approved' then
              new.status := 'pending';
            end if;
          end if;
          return new;
        end;
        $fn$;
        create trigger plant_locations_guard
          before insert or update on public.plant_locations
          for each row execute function public.plant_locations_guard();
      `);
      for (const [index, file] of PHOTO_SPOT_MIGRATIONS.entries()) {
        await applyOn(fresh, file);
        if (index === 0) {
          await fresh.exec(`
            insert into public.plants (id, common_name) values
              ('ocotillo', 'Ocotillo'),
              ('red-yucca', 'Red Yucca');
            insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard)
            values ('spot-oco', 'ocotillo', 31.890000, -110.940000, 'approved', false);
            insert into public.photos (id, plant_id, file, caption, sort_order, location_id)
            values
              ('${PHOTO_MATCH}', 'ocotillo', 'ocotillo.jpg', 'Habit', 1, 'spot-oco'),
              ('${PHOTO_MISMATCH}', 'red-yucca', 'yucca.jpg', 'Habit', 1, 'spot-oco');
          `);
        }
        const view = await fresh.query<{ def: string }>(
          "select pg_get_viewdef('public.photo_spots'::regclass, true) as def",
        );
        const def = view.rows[0]?.def ?? "";
        expect(def, file).toMatch(/plant_locations\.plant_id\s*=\s*photos\.plant_id|photos\.plant_id\s*=\s*plant_locations\.plant_id/);
        const spots = await fresh.query<{ photo_id: string }>(
          "select photo_id from public.photo_spots order by photo_id",
        );
        expect(spots.rows.map((row) => row.photo_id), file).toEqual([PHOTO_MATCH]);
      }
      const shield = await fresh.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(`
        select rel.relrowsecurity, rel.relforcerowsecurity
        from pg_class as rel
        join pg_namespace as nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'field_admin' and rel.relname = 'community_groundwork_backup'
      `);
      expect(shield.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
      const policies = await fresh.query<{ polname: string }>(
        "select polname from pg_policy where polrelid = 'field_admin.community_groundwork_backup'::regclass",
      );
      expect(policies.rows).toEqual([]);
      const grants = await fresh.query<{ grantee: string }>(`
        select grantee
        from information_schema.role_table_grants
        where table_schema = 'field_admin'
          and table_name = 'community_groundwork_backup'
          and grantee in ('public', 'anon', 'authenticated', 'service_role')
      `);
      expect(grants.rows).toEqual([]);
      const indexes = await fresh.query<{ indexname: string }>(`
        select indexname from pg_indexes
        where indexname in (
          'plants_community_id_idx',
          'plant_locations_community_id_idx',
          'plant_locations_plant_community_idx',
          'photos_community_id_idx',
          'photos_plant_community_idx',
          'photos_location_community_idx',
          'location_audit_community_id_idx',
          'admin_communities_community_id_idx'
        )
        order by indexname
      `);
      expect(indexes.rows.map((row) => row.indexname)).toEqual([...COMMUNITY_FK_INDEXES].sort());
      const viewOptions = await fresh.query<{ reloptions: string[] | null }>(`
        select rel.reloptions
        from pg_class as rel
        join pg_namespace as nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public' and rel.relname = 'photo_spots'
      `);
      expect(viewOptions.rows[0]?.reloptions ?? []).toContain("security_invoker=false");
      const viewColumns = await fresh.query<{ column_name: string }>(`
        select column_name
        from information_schema.columns
        where table_schema = 'public' and table_name = 'photo_spots'
        order by column_name
      `);
      expect(viewColumns.rows.map((row) => row.column_name)).toEqual(["location_id", "photo_id", "plant_id"]);
      await fresh.exec(`
        insert into public.plant_locations (id, plant_id, lat, lon, status, private_yard)
        values ('spot-pending', 'ocotillo', 31.891000, -110.941000, 'pending', false);
        insert into public.photos (id, plant_id, file, caption, sort_order, location_id)
        values ('${PHOTO_PENDING}', 'ocotillo', 'pending.jpg', 'Hidden', 2, 'spot-pending');
      `);
      const visible = await asRole<{ photo_id: string }>(
        fresh,
        "anon",
        "select photo_id::text as photo_id from public.photo_spots order by photo_id",
      );
      expect(visible.map((row) => row.photo_id)).toEqual([PHOTO_MATCH]);
      expect(visible.map((row) => row.photo_id)).not.toContain(PHOTO_PENDING);
      await expect(
        asRole(fresh, "anon", "select private_note from public.photo_spots"),
      ).rejects.toThrow(/private_note|column/i);
      await fresh.exec(`
        create schema if not exists supabase_migrations;
        create table if not exists supabase_migrations.schema_migrations (
          version text primary key,
          name text
        );
        insert into supabase_migrations.schema_migrations (version, name) values
          ('20261102163600', '20261102180000_photo_spots'),
          ('20261112233600', '20261112230000_admin_field_check_draft'),
          ('20261113003600', '20261113000100_field_check_identity_and_photo_spots'),
          ('20261129155026', '20261129140000_community_groundwork'),
          ('20261129163625', '20261129180000_community_followups');
      `);
      await applyOn(fresh, "supabase/rollback/20261129180000_community_followups_down.sql");
      const afterUndo = await fresh.query<{ indexname: string }>(`
        select indexname from pg_indexes
        where indexname in (
          'plants_community_id_idx',
          'plant_locations_community_id_idx',
          'plant_locations_plant_community_idx',
          'photos_community_id_idx',
          'photos_plant_community_idx',
          'photos_location_community_idx',
          'location_audit_community_id_idx',
          'admin_communities_community_id_idx'
        )
      `);
      expect(afterUndo.rows).toEqual([]);
      const unshielded = await fresh.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(`
        select rel.relrowsecurity, rel.relforcerowsecurity
        from pg_class as rel
        join pg_namespace as nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'field_admin' and rel.relname = 'community_groundwork_backup'
      `);
      expect(unshielded.rows[0]).toEqual({ relrowsecurity: false, relforcerowsecurity: false });
      const afterFive = await fresh.query<{ name: string }>(
        "select name from supabase_migrations.schema_migrations where name = '20261129180000_community_followups'",
      );
      expect(afterFive.rows).toEqual([]);
      await applyOn(fresh, "supabase/rollback/20261129140000_community_groundwork_down.sql");
      await applyOn(fresh, "supabase/rollback/20261113000100_field_check_identity_and_photo_spots_down.sql");
      await applyOn(fresh, "supabase/rollback/20261112230000_admin_field_check_draft_down.sql");
      await applyOn(fresh, "supabase/rollback/20261102180000_photo_spots_down.sql");
      const history = await fresh.query<{ name: string }>(
        "select name from supabase_migrations.schema_migrations order by name",
      );
      expect(history.rows).toEqual([]);
      const shape = await fresh.query<{ photos_id: string; plants_id: string; field_admin: string | null; photo_spots: string | null; location_id: string | null; revision: string | null }>(`
        select
          (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'photos' and column_name = 'id') as photos_id,
          (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'plants' and column_name = 'id') as plants_id,
          to_regnamespace('field_admin')::text as field_admin,
          to_regclass('public.photo_spots')::text as photo_spots,
          (select column_name from information_schema.columns where table_schema = 'public' and table_name = 'photos' and column_name = 'location_id') as location_id,
          (select column_name from information_schema.columns where table_schema = 'public' and table_name = 'catalog_settings' and column_name = 'catalog_revision') as revision
      `);
      expect(shape.rows[0]).toEqual({
        photos_id: "uuid",
        plants_id: "text",
        field_admin: null,
        photo_spots: null,
        location_id: null,
        revision: null,
      });
      await fresh.exec("drop table supabase_migrations.schema_migrations");
      await fresh.exec("drop schema supabase_migrations");
      await applyOn(fresh, "supabase/rollback/20261129180000_community_followups_down.sql");
      await applyOn(fresh, "supabase/rollback/20261129140000_community_groundwork_down.sql");
      await applyOn(fresh, "supabase/rollback/20261113000100_field_check_identity_and_photo_spots_down.sql");
      await applyOn(fresh, "supabase/rollback/20261112230000_admin_field_check_draft_down.sql");
      await applyOn(fresh, "supabase/rollback/20261102180000_photo_spots_down.sql");
    } finally {
      await fresh.close();
    }
  });
});

const UNCONFIRMED = "77777777-7777-4777-8777-777777777777";
const CONFIRMED = "88888888-8888-4888-8888-888888888888";

describe("confirmed admin grant", () => {
  let confirmDb: PGlite;

  beforeAll(async () => {
    confirmDb = new PGlite();
    await confirmDb.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create role supabase_auth_admin nologin;
      create schema auth;
      create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz
      );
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
        sort_order integer not null default 0
      );
    `);
    for (const file of [
      "supabase/migrations/20261102180000_photo_spots.sql",
      "supabase/migrations/20261112230000_admin_field_check_draft.sql",
      "supabase/migrations/20261113000100_field_check_identity_and_photo_spots.sql",
      "supabase/migrations/20261129140000_community_groundwork.sql",
      "supabase/migrations/20261129180000_community_followups.sql",
      "supabase/migrations/20261129190000_admin_grant_requires_confirmed_email.sql",
    ]) {
      await applyOn(confirmDb, file);
    }
    await applyOn(confirmDb, "supabase/migrations/20261129190000_admin_grant_requires_confirmed_email.sql");
    await confirmDb.exec(`
      insert into field_admin.admin_emails (email, display_name) values
        ('unconfirmed@example.com', 'Unconfirmed'),
        ('ready@example.com', 'Ready');
    `);
  });

  afterAll(async () => {
    await confirmDb?.close();
  });

  it("does not grant an allow-listed user until the email is confirmed", async () => {
    await confirmDb.exec(`
      insert into auth.users (id, email, email_confirmed_at)
      values ('${UNCONFIRMED}', 'unconfirmed@example.com', null);
    `);
    const before = await confirmDb.query<{ n: number }>(
      `select count(*)::int as n from field_admin.admins where user_id = '${UNCONFIRMED}'`,
    );
    expect(before.rows[0]?.n).toBe(0);
    await confirmDb.exec(`
      update auth.users
      set email_confirmed_at = '2026-11-29T18:10:00Z'
      where id = '${UNCONFIRMED}';
    `);
    const after = await confirmDb.query<{ n: number; display_name: string }>(`
      select count(*)::int as n, min(display_name) as display_name
      from field_admin.admins where user_id = '${UNCONFIRMED}'
    `);
    expect(after.rows[0]).toEqual({ n: 1, display_name: "Unconfirmed" });
    const membership = await confirmDb.query<{ n: number }>(
      `select count(*)::int as n from field_admin.admin_communities where user_id = '${UNCONFIRMED}'`,
    );
    expect(membership.rows[0]?.n).toBe(1);
  });

  it("grants an insert that is already confirmed and does not add a second row", async () => {
    await confirmDb.exec(`
      insert into auth.users (id, email, email_confirmed_at)
      values ('${CONFIRMED}', 'ready@example.com', '2026-11-29T18:00:00Z');
    `);
    const once = await confirmDb.query<{ n: number }>(
      `select count(*)::int as n from field_admin.admins where user_id = '${CONFIRMED}'`,
    );
    expect(once.rows[0]?.n).toBe(1);
    await confirmDb.exec(`
      update auth.users
      set email_confirmed_at = '2026-11-29T18:20:00Z'
      where id = '${CONFIRMED}';
      update field_admin.admin_emails
      set display_name = 'Ready'
      where email = 'ready@example.com';
    `);
    const twice = await confirmDb.query<{ admins: number; communities: number }>(`
      select
        (select count(*)::int from field_admin.admins where user_id = '${CONFIRMED}') as admins,
        (select count(*)::int from field_admin.admin_communities where user_id = '${CONFIRMED}') as communities
    `);
    expect(twice.rows[0]).toEqual({ admins: 1, communities: 1 });
  });

  it("undo restores the earlier grant and can run twice", async () => {
    const down = "supabase/rollback/20261129190000_admin_grant_requires_confirmed_email_down.sql";
    await applyOn(confirmDb, down);
    await applyOn(confirmDb, down);
    const trigger = await confirmDb.query<{ def: string }>(
      "select pg_get_triggerdef(oid) as def from pg_trigger where tgname = 'field_admin_grant_on_user'",
    );
    expect(trigger.rows[0]?.def ?? "").not.toContain("email_confirmed_at");
    const body = await confirmDb.query<{ src: string }>(
      "select prosrc as src from pg_proc where proname = 'grant_matching_admins'",
    );
    expect(body.rows[0]?.src ?? "").not.toContain("email_confirmed_at");
  });
});

async function applyOn(database: PGlite, relative: string) {
  await database.exec(readFileSync(path.join(process.cwd(), relative), "utf8"));
}

async function asRole<T>(
  database: PGlite,
  role: "anon" | "authenticated",
  sql: string,
  uid?: string,
  commit = false,
): Promise<T[]> {
  await database.exec("begin");
  try {
    await database.exec(`set local role ${role}`);
    if (uid) await database.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`);
    const result = await database.query<T>(sql);
    await database.exec(commit ? "commit" : "rollback");
    return result.rows;
  } catch (error) {
    await database.exec("rollback");
    throw error;
  }
}

async function anonCatalog(database: PGlite): Promise<Record<string, unknown[]>> {
  const plants = PLANT_COLUMNS.join(", ");
  const photos = PHOTO_COLUMNS.join(", ");
  const locations = LOCATION_COLUMNS.join(", ");
  const spots = PHOTO_SPOT_COLUMNS.join(", ");
  const plantRows = await asRole(database, "anon", `select ${plants} from public.plants order by id`).catch((error: unknown) => {
    throw new Error(`plants: ${error instanceof Error ? error.message : String(error)}`);
  });
  const photoRows = await asRole(database, "anon", `select ${photos} from public.photos order by sort_order, id`);
  const locationRows = await asRole(
    database,
    "anon",
    `select ${locations} from public.plant_locations where status = 'approved' order by id`,
  );
  const spotRows = await asRole(database, "anon", `select ${spots} from public.photo_spots order by photo_id`);
  const settingsRows = await asRole(database, "anon", "select catalog_revision from public.catalog_settings where id = 1");
  return {
    plants: plantRows,
    photos: photoRows,
    plant_locations: locationRows,
    photo_spots: spotRows,
    catalog_settings: settingsRows,
  };
}

async function asUser<T>(uid: string, sql: string): Promise<T[]> {
  await db.exec("begin");
  try {
    await db.exec("set local role authenticated");
    await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`);
    const result = await db.query<T>(sql);
    await db.exec("commit");
    return result.rows;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}
