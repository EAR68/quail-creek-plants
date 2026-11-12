import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const NEIGHBOR = "22222222-2222-4222-8222-222222222222";
const MOVE_A = "33333333-3333-4333-8333-333333333333";
const MOVE_B = "44444444-4444-4444-8444-444444444444";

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
        id text primary key,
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
    await applyFile("supabase/migrations/20261102180000_photo_spots.sql");
    await applyFile("supabase/migrations/20261112230000_admin_field_check_draft.sql");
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
});
