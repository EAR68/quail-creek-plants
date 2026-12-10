import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const NEIGHBOR = "22222222-2222-4222-8222-222222222222";
const ADD_A = "3f9a12bc-1111-4111-8111-111111111111";
const ADD_B = "4f9a12bc-2222-4222-8222-222222222222";
const ADD_C = "5f9a12bc-3333-4333-8333-333333333333";
const ADD_D = "6f9a12bc-4444-4444-8444-444444444444";
const ADD_E = "7f9a12bc-5555-4555-8555-555555555555";
const PHOTO = "aaaa1111-1111-4111-8111-aaaaaaaaaaaa";
const REMOVE = "bbbb2222-2222-4222-8222-bbbbbbbbbbbb";

let db: PGlite;

function locationId(requestId: string, plantId = "ocotillo"): string {
  return `${plantId}-field-${requestId.slice(0, 8)}`;
}

async function applyFile(relative: string) {
  await db.exec(readFileSync(path.join(process.cwd(), relative), "utf8"));
}

async function asRole<T>(role: "anon" | "authenticated", uid: string | null, sql: string): Promise<T[]> {
  await db.exec("begin");
  try {
    await db.exec(`set local role ${role}`);
    if (uid) await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`);
    const result = await db.query<T>(sql);
    await db.exec("commit");
    return result.rows;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

describe("add plant here database", () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
      create schema field_admin;
      grant usage on schema field_admin to authenticated;
      create table field_admin.admins (
        user_id uuid primary key references auth.users (id),
        display_name text not null default ''
      );
      create table public.plants (
        id text primary key,
        common_name text not null,
        community_id text not null default 'quail-creek'
      );
      create table public.catalog_settings (
        id integer primary key,
        yard_spots_publishable boolean not null default false,
        catalog_revision bigint not null default 1
      );
      insert into public.catalog_settings (id) values (1);
      create table public.plant_locations (
        id text primary key,
        plant_id text not null references public.plants (id),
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
        community_id text not null default 'quail-creek',
        constraint location_owner_ok check (
          private_yard = false or status <> 'approved' or owner_ok_at is not null
        ),
        constraint owner_ok_by_present check (
          owner_ok_at is null or length(btrim(coalesce(owner_ok_by, ''))) > 0
        ),
        constraint plant_locations_plant_id_lat_lon_key unique (plant_id, lat, lon)
      );
      create table public.photos (
        id uuid primary key,
        plant_id text not null,
        file text not null,
        caption text not null default '',
        sort_order integer not null default 0,
        location_id text,
        community_id text not null default 'quail-creek',
        unique (plant_id, file)
      );
      create table field_admin.spot_state (
        location_id text primary key references public.plant_locations (id) on delete cascade,
        confirmed_at timestamptz,
        confirmed_by uuid
      );
      create table field_admin.location_audit (
        id uuid primary key default gen_random_uuid(),
        location_id text not null,
        action text not null,
        created_at timestamptz not null default now()
      );
      create schema storage;
      create table storage.objects (
        id uuid primary key default gen_random_uuid(),
        bucket_id text,
        name text,
        owner uuid
      );
      insert into auth.users (id, email) values
        ('${ADMIN}', 'admin@example.com'),
        ('${NEIGHBOR}', 'neighbor@example.com');
      insert into field_admin.admins (user_id, display_name) values ('${ADMIN}', 'Pat');
      insert into public.plants (id, common_name) values ('ocotillo', 'Ocotillo'), ('mesquite', 'Mesquite');
      insert into public.plant_locations (id, plant_id, lat, lon, status, path_name)
      values ('ocotillo-1', 'ocotillo', 31.890000, -110.940000, 'approved', 'Desert Bell');
    `);
    await db.exec(`
      create or replace function field_admin.is_admin()
      returns boolean language sql stable security definer set search_path = '' as $function$
        select exists (select 1 from field_admin.admins where user_id = auth.uid());
      $function$;
      create or replace function field_admin.actor()
      returns table (user_id uuid, email text, display_name text)
      language plpgsql stable security definer set search_path = '' as $function$
      declare
        v_id uuid := auth.uid();
      begin
        if v_id is null or not exists (select 1 from field_admin.admins where admins.user_id = v_id) then
          raise exception 'not_admin' using errcode = '42501';
        end if;
        user_id := v_id;
        email := 'admin@example.com';
        display_name := 'Pat';
        return next;
      end;
      $function$;
      create or replace function field_admin.round6(p_value numeric)
      returns numeric language plpgsql immutable set search_path = '' as $function$
      begin
        if p_value is null then raise exception 'bad_coordinate'; end if;
        return round(p_value, 6);
      end;
      $function$;
      create or replace function field_admin.meters_between(lat1 numeric, lon1 numeric, lat2 numeric, lon2 numeric)
      returns numeric language sql immutable set search_path = '' as $function$
        select (6371000 * 2 * asin(least(1, sqrt(
          power(sin(radians((lat2 - lat1)::float8) / 2), 2)
          + cos(radians(lat1::float8)) * cos(radians(lat2::float8)) * power(sin(radians((lon2 - lon1)::float8) / 2), 2)
        ))))::numeric;
      $function$;
      create or replace function field_admin.bump_revision()
      returns bigint language plpgsql security definer set search_path = '' as $function$
      declare v_revision bigint;
      begin
        update public.catalog_settings set catalog_revision = catalog_revision + 1 where id = 1 returning catalog_revision into v_revision;
        if v_revision is null then raise exception 'revision_missing'; end if;
        return v_revision;
      end;
      $function$;
      grant execute on function field_admin.is_admin() to authenticated;
    `);
    await applyFile("supabase/migrations/20261210180000_admin_add_location.sql");
    await db.exec(`
      alter table storage.objects enable row level security;
      alter table storage.objects force row level security;
      grant usage on schema storage to authenticated;
      grant select, insert, update, delete on storage.objects to authenticated;
    `);
    await applyFile("supabase/migrations/20261210180100_admin_add_location_storage.sql");
    await applyFile("supabase/migrations/20261210220000_admin_add_location_followup.sql");
    await applyFile("supabase/migrations/20261210233000_admin_field_photo_cap.sql");
  });

  afterAll(async () => {
    await db?.close();
  });

  it("lets anon and a non-admin call none of the three RPCs", async () => {
    const call = `select public.admin_add_location('${ADD_A}', '${locationId(ADD_A)}', 'ocotillo', 31.891, -110.94, 6, 'gps', false, false, false)`;
    await expect(asRole("anon", null, call)).rejects.toThrow(/permission denied/i);
    await expect(asRole("authenticated", NEIGHBOR, call)).rejects.toThrow(/not_admin/i);
  });

  it("saves a public spot as approved, replays the same request, and refuses a changed payload", async () => {
    const id = locationId(ADD_A);
    const saved = await asRole<{ admin_add_location: { ok: boolean; status: string; private_yard: boolean; replayed: boolean } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${ADD_A}', '${id}', 'ocotillo', 31.891000, -110.940000, 6, 'gps', false, false, false) as admin_add_location`,
    );
    expect(saved[0]?.admin_add_location).toMatchObject({ ok: true, status: "approved", private_yard: false, replayed: false });
    const row = await db.query<{ status: string; private_yard: boolean; accuracy: string; public_note: string | null }>(
      `select status, private_yard, accuracy, public_note from public.plant_locations where id = '${id}'`,
    );
    expect(row.rows[0]).toMatchObject({ status: "approved", private_yard: false, public_note: null });
    expect(row.rows[0]?.accuracy).toContain("phone GPS");
    const again = await asRole<{ admin_add_location: { replayed: boolean } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${ADD_A}', '${id}', 'ocotillo', 31.891000, -110.940000, 6, 'gps', false, false, false) as admin_add_location`,
    );
    expect(again[0]?.admin_add_location.replayed).toBe(true);
    const count = await db.query<{ count: string }>(`select count(*)::text as count from public.plant_locations where id = '${id}'`);
    expect(count.rows[0]?.count).toBe("1");
    await expect(
      asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location('${ADD_A}', '${id}', 'ocotillo', 31.891500, -110.940000, 6, 'gps', false, false, false)`,
      ),
    ).rejects.toThrow(/request_mismatch/);
  });

  it("returns a nearby spot instead of inserting, and still refuses the exact same point", async () => {
    const id = locationId(ADD_B);
    const near = await asRole<{ admin_add_location: { ok: boolean; code: string; near_location_id: string } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${ADD_B}', '${id}', 'ocotillo', 31.890050, -110.940000, 8, 'drag', false, false, false) as admin_add_location`,
    );
    expect(near[0]?.admin_add_location.ok).toBe(false);
    expect(near[0]?.admin_add_location.code).toBe("possible_duplicate");
    expect(near[0]?.admin_add_location.near_location_id).toBe("ocotillo-1");
    const none = await db.query(`select 1 from public.plant_locations where id = '${id}'`);
    expect(none.rows).toHaveLength(0);
    await expect(
      asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location('${ADD_C}', '${locationId(ADD_C)}', 'ocotillo', 31.890000, -110.940000, 4, 'arrows', true, false, false)`,
      ),
    ).rejects.toThrow(/same_plant_overlap/);
  });

  it("saves a yard as pending without owner OK and approved when the owner said OK", async () => {
    const pendingId = locationId(ADD_D);
    const pending = await asRole<{ admin_add_location: { status: string; public_note: string } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${ADD_D}', '${pendingId}', 'ocotillo', 31.893000, -110.942000, null, 'drag', false, true, false) as admin_add_location`,
    );
    expect(pending[0]?.admin_add_location.status).toBe("pending");
    expect(pending[0]?.admin_add_location.public_note).toBe("View from sidewalk—private property");
    const pendingRow = await db.query<{ owner_ok_at: string | null; private_yard: boolean }>(
      `select owner_ok_at::text, private_yard from public.plant_locations where id = '${pendingId}'`,
    );
    expect(pendingRow.rows[0]).toMatchObject({ owner_ok_at: null, private_yard: true });
    const approvedId = locationId(ADD_E);
    const approved = await asRole<{ admin_add_location: { status: string } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${ADD_E}', '${approvedId}', 'ocotillo', 31.893500, -110.942500, 5, 'gps', false, true, true) as admin_add_location`,
    );
    expect(approved[0]?.admin_add_location.status).toBe("approved");
    const approvedRow = await db.query<{ owner_ok_by: string }>(
      `select owner_ok_by from public.plant_locations where id = '${approvedId}'`,
    );
    expect(approvedRow.rows[0]?.owner_ok_by).toBe("Pat");
    const flag = await db.query<{ yard_spots_publishable: boolean }>(
      "select yard_spots_publishable from public.catalog_settings where id = 1",
    );
    expect(flag.rows[0]?.yard_spots_publishable).toBe(false);
  });

  it("refuses a pin more than 5 km from the clubhouse", async () => {
    const far = "8f9a12bc-6666-4666-8666-666666666666";
    await expect(
      asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location('${far}', '${locationId(far)}', 'ocotillo', 31.950000, -110.941624, 10, 'gps', false, false, false)`,
      ),
    ).rejects.toThrow(/too_far_from_community/);
  });

  it("registers a photo only after the file exists, then undo deletes the photo row before the spot", async () => {
    const id = locationId(ADD_A);
    const file = `field_${PHOTO}.jpg`;
    await expect(
      asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location_photo('${PHOTO}', '${id}', '${PHOTO}', '${file}', 'Ocotillo: a photo from this spot')`,
      ),
    ).rejects.toThrow(/photo_not_uploaded/);
    await db.exec(`
      insert into storage.objects (bucket_id, name, owner)
      values ('plant-photos', 'ocotillo/${file}', '${ADMIN}')
    `);
    const added = await asRole<{ admin_add_location_photo: { ok: boolean; replayed: boolean } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location_photo('${PHOTO}', '${id}', '${PHOTO}', '${file}', 'Ocotillo: a photo from this spot') as admin_add_location_photo`,
    );
    expect(added[0]?.admin_add_location_photo).toMatchObject({ ok: true, replayed: false });
    const removed = await asRole<{ admin_remove_added_location: { files: string[] } }>(
      "authenticated",
      ADMIN,
      `select public.admin_remove_added_location('${REMOVE}', '${id}') as admin_remove_added_location`,
    );
    expect(removed[0]?.admin_remove_added_location.files).toEqual([`ocotillo/${file}`]);
    const photos = await db.query(`select 1 from public.photos where location_id = '${id}' or id = '${PHOTO}'`);
    expect(photos.rows).toHaveLength(0);
    const spot = await db.query(`select 1 from public.plant_locations where id = '${id}'`);
    expect(spot.rows).toHaveLength(0);
    await expect(
      asRole("authenticated", ADMIN, `select public.admin_remove_added_location('dddd4444-4444-4444-8444-dddddddddddd', 'ocotillo-1')`),
    ).rejects.toThrow(/not_added_in_field/);
  });

  it("lets an admin upload only a field photo name, and delete only their own file", async () => {
    const okName = "ocotillo/field_cccc3333-3333-4333-8333-cccccccccccc.jpg";
    const curator = "ocotillo/ocotillo_1_base.jpg";
    await asRole("authenticated", ADMIN, `insert into storage.objects (bucket_id, name, owner) values ('plant-photos', '${okName}', '${ADMIN}')`);
    await expect(
      asRole("authenticated", ADMIN, `insert into storage.objects (bucket_id, name, owner) values ('plant-photos', '${curator}', '${ADMIN}')`),
    ).rejects.toThrow(/row-level security|policy/i);
    await expect(
      asRole("authenticated", NEIGHBOR, `insert into storage.objects (bucket_id, name, owner) values ('plant-photos', 'ocotillo/field_bbbb2222-2222-4222-8222-bbbbbbbbbbbb.jpg', '${NEIGHBOR}')`),
    ).rejects.toThrow(/row-level security|policy/i);
    const deleted = await asRole(
      "authenticated",
      ADMIN,
      `delete from storage.objects where name = '${okName}' returning name`,
    );
    expect(deleted).toHaveLength(1);
  });

  it("stops at five photos, lists only this admin's yard spots, and will not remove someone else's add", async () => {
    const other = "33333333-3333-4333-8333-333333333333";
    await db.exec(`
      insert into auth.users (id, email) values ('${other}', 'other-admin@example.com')
      on conflict (id) do nothing;
      insert into field_admin.admins (user_id, display_name) values ('${other}', 'Sam')
      on conflict (user_id) do nothing;
    `);
    const request = "9f9a12bc-9999-4999-8999-999999999999";
    const id = locationId(request);
    await asRole(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${request}', '${id}', 'ocotillo', 31.894200, -110.943000, 5, 'gps', false, true, false)`,
    );
    for (let index = 1; index <= 5; index += 1) {
      const photo = `bbbb000${index}-1111-4111-8111-bbbbbbbbbbb${index}`;
      const file = `field_${photo}.jpg`;
      await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('plant-photos', 'ocotillo/${file}', '${ADMIN}')`);
      await asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location_photo('${photo}', '${id}', '${photo}', '${file}', 'Ocotillo photo ${index}')`,
      );
    }
    const sixth = "bbbb0006-1111-4111-8111-bbbbbbbbbbb6";
    await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('plant-photos', 'ocotillo/field_${sixth}.jpg', '${ADMIN}')`);
    await expect(
      asRole(
        "authenticated",
        ADMIN,
        `select public.admin_add_location_photo('${sixth}', '${id}', '${sixth}', 'field_${sixth}.jpg', 'too many')`,
      ),
    ).rejects.toThrow(/too_many_photos/);
    const mine = await asRole<{ admin_my_added_locations: { location_id: string; status: string; private_yard: boolean }[] }>(
      "authenticated",
      ADMIN,
      "select public.admin_my_added_locations() as admin_my_added_locations",
    );
    const rows = mine[0]?.admin_my_added_locations ?? [];
    expect(rows.some((row) => row.location_id === id && row.status === "pending" && row.private_yard === true)).toBe(true);
    const theirs = await asRole<{ admin_my_added_locations: unknown[] }>(
      "authenticated",
      other,
      "select public.admin_my_added_locations() as admin_my_added_locations",
    );
    expect(theirs[0]?.admin_my_added_locations).toEqual([]);
    await expect(
      asRole("authenticated", other, `select public.admin_remove_added_location('eeee5555-5555-4555-8555-eeeeeeeeeeee', '${id}')`),
    ).rejects.toThrow(/not_added_in_field/);
    await expect(asRole("authenticated", NEIGHBOR, "select public.admin_my_added_locations()")).rejects.toThrow(/not_admin/);
  });

  it("does not count catalog photos toward the five field-photo cap", async () => {
    const request = "8f9a12bc-6666-4666-8666-666666666666";
    const id = locationId(request);
    await asRole(
      "authenticated",
      ADMIN,
      `select public.admin_add_location('${request}', '${id}', 'ocotillo', 31.895000, -110.944000, 5, 'gps', false, false, false)`,
    );
    for (let index = 1; index <= 6; index += 1) {
      const photoId = `cccc000${index}-1111-4111-8111-ccccccccccc${index}`;
      await db.exec(
        `insert into public.photos (id, plant_id, file, caption, sort_order, location_id) values ('${photoId}', 'ocotillo', 'ocotillo_${index}_base.jpg', 'catalog', ${index}, '${id}')`,
      );
    }
    const field = "dddd0001-1111-4111-8111-ddddddddddd1";
    await db.exec(`insert into storage.objects (bucket_id, name, owner) values ('plant-photos', 'ocotillo/field_${field}.jpg', '${ADMIN}')`);
    const added = await asRole<{ admin_add_location_photo: { ok: boolean } }>(
      "authenticated",
      ADMIN,
      `select public.admin_add_location_photo('${field}', '${id}', '${field}', 'field_${field}.jpg', 'from the sidewalk') as admin_add_location_photo`,
    );
    expect(added[0]?.admin_add_location_photo.ok).toBe(true);
  });
});
