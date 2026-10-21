import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import bundled from "../../catalog/plants.json";
import {
  YARD_EXACT_SPOT_BODY,
  YARD_EXACT_SPOT_HEADING,
  YARD_EXACT_SPOT_PARAGRAPHS,
} from "../../src/data/yardExactSpotCopy";
import { importCatalog } from "./importCatalog";
import { publishCatalog } from "./publishCatalog";

/** Same shape as the Curator's file: 11 plants and 13 spots, each with its own id. */
function curatorElevenPlants() {
  const counts: Array<[string, number]> = [
    ["tecoma-orange-jubilee", 1],
    ["slipper-plant", 1],
    ["lantana", 2],
    ["red-bird-of-paradise", 1],
    ["red-yucca", 1],
    ["ocotillo", 2],
    ["sacred-datura", 1],
    ["brittlebush", 1],
    ["desert-willow", 1],
    ["fairy-duster", 1],
    ["prickly-pear", 1],
  ];
  return counts.map(([id, spots], plantIndex) => ({
    id,
    common_name: id,
    locations: Array.from({ length: spots }, (_, spotIndex) => ({
      id: `${id}-${spotIndex + 1}`,
      lat: 31 + plantIndex / 100,
      lon: -110 - spotIndex / 100,
      note: `Quail Creek, Sahuarita AZ; average of ${spotIndex + 2} photos`,
    })),
  }));
}

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(here, "../../supabase/migrations");

async function applyMigrations(db: { query: (sql: string) => Promise<unknown> }) {
  const files = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    await db.query(readFileSync(path.join(migrationsDir, file), "utf8"));
  }
}
// Local Postgres only. The OS user needs a role that can createdb.
// Peer auth through this socket. See supabase/README.md, "Checking this on a computer".
const socket = "/var/run/postgresql";
const CLEAN_JPEG = Buffer.from(
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwT/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCbAFAH/9k=",
  "base64",
);
const bundledPlants = bundled as Array<Record<string, unknown>>;

let client: pg.Client;
let databaseName = "";

async function asRole<T>(role: string, fn: () => Promise<T>): Promise<T> {
  await client.query(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await client.query("reset role");
  }
}

beforeAll(async () => {
  databaseName = `qc_phase1_${process.pid}`;
  execFileSync("createdb", [databaseName], { stdio: "pipe" });
  client = new pg.Client({ host: socket, database: databaseName });
  await client.connect();
  await applyMigrations(client);
}, 20000);

afterAll(async () => {
  if (client) await client.end();
  if (databaseName) execFileSync("dropdb", ["--if-exists", databaseName], { stdio: "pipe" });
});

beforeEach(async () => {
  await client.query("reset role");
  await client.query("truncate plant_locations, photos, plants, catalog_releases");
  await client.query("update catalog_settings set yard_spots_publishable = false");
});

describe("catalog database", () => {
  it("locks all four tables and lets the public read only approved common-area spots", async () => {
    const locks = await client.query<{ relname: string; relrowsecurity: boolean }>(
      `select relname, relrowsecurity
       from pg_class
       where relname in ('plants', 'photos', 'plant_locations', 'catalog_releases')
       order by relname`,
    );
    expect(locks.rows.map((row) => [row.relname, row.relrowsecurity])).toEqual([
      ["catalog_releases", true],
      ["photos", true],
      ["plant_locations", true],
      ["plants", true],
    ]);

    await client.query(
      `insert into plants (id, common_name) values ('ocotillo', 'Ocotillo'), ('yard', 'Yard')`,
    );
    await client.query(
      `insert into plant_locations (plant_id, lat, lon, status, private_yard)
       values ('ocotillo', 31.893680, -110.943424, 'approved', false)`,
    );
    await client.query(
      `insert into plant_locations (plant_id, lat, lon, status, private_yard)
       values ('yard', 31.111111, -110.222222, 'pending', false)`,
    );
    await client.query(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by, public_note)
       values (
         'yard', 31.500000, -110.500000, 'approved', true,
         '2026-10-21T15:00:00Z', 'Casey Owner', 'By the private patio'
       )`,
    );

    const visible = await asRole("anon", async () => {
      const rows = await client.query<{ lat: string; lon: string }>(
        "select lat::text, lon::text from plant_locations order by lat",
      );
      return rows.rows;
    });
    expect(visible).toEqual([{ lat: "31.893680", lon: "-110.943424" }]);
    await expect(
      asRole("anon", () => client.query("select owner_ok_by from plant_locations")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("anon", () => client.query("select owner_ok_at from plant_locations")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("anon", () => client.query("select private_note from plant_locations")),
    ).rejects.toThrow(/permission denied/i);

    const readablePlants = await asRole("anon", () =>
      client.query<{ id: string }>("select id from plants order by id"),
    );
    expect(readablePlants.rows.map((row) => row.id)).toEqual(["ocotillo", "yard"]);
  });

  it("refuses the public role any read of release records", async () => {
    await expect(asRole("anon", () => client.query("select * from catalog_releases"))).rejects.toThrow(
      /permission denied/i,
    );
  });

  it("keeps an approved private yard at its exact spot once the owner has agreed", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const columns = await client.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_name = 'plant_locations'
         and column_name in (
           'blurred_lat', 'blurred_lon', 'blur_radius_m', 'private_display',
           'owner_ok_at', 'owner_ok_by', 'private_yard'
         )`,
    );
    expect(columns.rows.map((row) => row.column_name).sort()).toEqual([
      "owner_ok_at",
      "owner_ok_by",
      "private_yard",
    ]);

    await expect(
      client.query(
        `insert into plant_locations (plant_id, lat, lon, status, private_yard)
         values ('yard', 31.200000, -110.200000, 'approved', true)`,
      ),
    ).rejects.toThrow(/location_owner_ok/);

    const kept = await client.query<{ lat: string; lon: string; private_yard: boolean }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
       values (
         'yard', 31.200000, -110.200000, 'approved', true,
         '2026-10-21T15:00:00Z', 'Casey Owner'
       )
       returning lat::text, lon::text, private_yard`,
    );
    expect(kept.rows[0]).toEqual({
      lat: "31.200000",
      lon: "-110.200000",
      private_yard: true,
    });

    await expect(
      client.query(
        `update plant_locations set owner_ok_at = null where plant_id = 'yard'`,
      ),
    ).rejects.toThrow(/location_owner_ok/);

    const pending = await client.query<{ status: string; owner_ok_at: string | null }>(
      `insert into plant_locations (plant_id, lat, lon, private_yard)
       values ('yard', 31.300000, -110.300000, true)
       returning status, owner_ok_at::text`,
    );
    expect(pending.rows[0]).toEqual({ status: "pending", owner_ok_at: null });

    const fresh = await client.query<{ status: string }>(
      `insert into plant_locations (plant_id, lat, lon)
       values ('yard', 31.310000, -110.310000)
       returning status`,
    );
    expect(fresh.rows[0].status).toBe("pending");
    await expect(
      client.query(
        `insert into plant_locations (plant_id, lat, lon, status)
         values ('yard', 31.320000, -110.320000, 'draft')`,
      ),
    ).rejects.toThrow(/location_status/);
  });

  it("imports the bundled catalog and does not undo a later privacy decision", async () => {
    const first = await importCatalog(client, bundledPlants, { statusWhenMissing: "approved" });
    expect(first).toEqual({ plants: 7, photos: 22, locations: 7 });

    const jubilee = await client.query<{
      lat: string;
      status: string;
      private_yard: boolean;
      summary: string;
    }>(
      `select loc.lat::text, loc.status, loc.private_yard, plants.summary
       from plant_locations loc
       join plants on plants.id = loc.plant_id
       where loc.plant_id = 'tecoma-orange-jubilee'`,
    );
    expect(jubilee.rows[0]).toMatchObject({
      lat: "31.893806",
      status: "approved",
      private_yard: false,
    });
    expect(jubilee.rows[0].summary.length).toBeGreaterThan(0);

    await client.query(
      `update plant_locations
       set status = 'pending', private_yard = true, owner_ok_by = 'Casey Owner'
       where plant_id = 'sacred-datura'`,
    );
    const stored = await client.query<{ lat: string; owner_ok_by: string }>(
      `select lat::text, owner_ok_by from plant_locations where plant_id = 'sacred-datura'`,
    );
    expect(stored.rows[0].owner_ok_by).toBe("Casey Owner");

    const edited = bundledPlants.map((plant) =>
      plant.id === "tecoma-orange-jubilee"
        ? { ...plant, summary: "Updated summary for the test." }
        : plant,
    );
    await importCatalog(client, edited, { statusWhenMissing: "approved" });

    const counts = await client.query<{ plants: string; photos: string; locations: string }>(
      `select
         (select count(*) from plants)::text as plants,
         (select count(*) from photos)::text as photos,
         (select count(*) from plant_locations)::text as locations`,
    );
    expect(counts.rows[0]).toEqual({ plants: "7", photos: "22", locations: "7" });

    const after = await client.query<{
      status: string;
      lat: string;
      private_yard: boolean;
      owner_ok_by: string | null;
      summary: string;
    }>(
      `select loc.status, loc.lat::text, loc.private_yard, loc.owner_ok_by, plants.summary
       from plant_locations loc
       join plants on plants.id = loc.plant_id
       where loc.plant_id = 'sacred-datura'
          or plants.id = 'tecoma-orange-jubilee'`,
    );
    const datura = after.rows.find((row) => row.owner_ok_by === "Casey Owner");
    const orange = after.rows.find((row) => row.summary === "Updated summary for the test.");
    expect(datura).toMatchObject({
      status: "pending",
      private_yard: true,
      lat: stored.rows[0].lat,
      owner_ok_by: "Casey Owner",
    });
    expect(orange?.summary).toBe("Updated summary for the test.");
  });

  it("approves only the requested location ids and never downgrades an approval", async () => {
    const catalog = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        species_unconfirmed: true,
        locations: [
          { id: "spot-keep", lat: 31.1, lon: -110.1, note: "Path" },
          { id: "spot-wait", lat: 31.2, lon: -110.2 },
        ],
      },
    ];
    await importCatalog(client, catalog, { statusWhenMissing: "pending", approveIds: ["spot-keep"] });
    const first = await client.query<{
      id: string;
      status: string;
      public_note: string | null;
      species_unconfirmed: boolean;
    }>(
      `select id, status, public_note, species_unconfirmed from plant_locations order by lat`,
    );
    expect(first.rows).toEqual([
      { id: "spot-keep", status: "approved", public_note: "Path", species_unconfirmed: true },
      { id: "spot-wait", status: "pending", public_note: null, species_unconfirmed: true },
    ]);

    const pendingFile = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        species_unconfirmed: true,
        locations: [
          { id: "spot-keep", lat: 31.1, lon: -110.1, note: "Path", status: "pending" },
          { id: "spot-wait", lat: 31.2, lon: -110.2, status: "pending" },
        ],
      },
    ];
    await importCatalog(client, pendingFile, { statusWhenMissing: "pending", approveIds: [] });
    const second = await client.query<{ id: string; status: string }>(
      `select id, status from plant_locations order by lat`,
    );
    expect(second.rows).toEqual([
      { id: "spot-keep", status: "approved" },
      { id: "spot-wait", status: "pending" },
    ]);
  });

  it("publishes a versioned public copy without private or pending coordinates", async () => {
    await importCatalog(client, bundledPlants, { statusWhenMissing: "approved" });
    await client.query(
      `update plant_locations
       set private_yard = true,
           status = 'approved',
           owner_ok_at = '2026-10-21T15:00:00Z',
           owner_ok_by = 'Casey Owner',
           private_note = 'By the private patio'
       where plant_id = 'sacred-datura'`,
    );
    await client.query(
      `update plant_locations
       set status = 'pending'
       where plant_id = 'slipper-plant'`,
    );
    const privateSpot = await client.query<{
      lat: string;
      lon: string;
    }>(
      `select lat::text, lon::text
       from plant_locations where plant_id = 'sacred-datura'`,
    );
    const slipper = bundledPlants.find((plant) => plant.id === "slipper-plant");
    const slipperSpot = (slipper?.locations as Array<{ lat: number; lon: number }>)[0];

    const outDir = mkdtempSync(path.join(tmpdir(), "qc-release-"));
    try {
      await client.query("update catalog_settings set yard_spots_publishable = true");
      const first = await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: () => CLEAN_JPEG,
      });
      const second = await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-22T12:00:00.000Z",
        readPhoto: () => CLEAN_JPEG,
      });

      expect(first.version).toBe(1);
      expect(second.version).toBe(2);
      const firstPlants = readFileSync(path.join(outDir, "v1", "plants.json"), "utf8");
      const secondPlants = readFileSync(path.join(outDir, "v2", "plants.json"), "utf8");
      const manifest = JSON.parse(readFileSync(path.join(outDir, "v1", "manifest.json"), "utf8"));
      expect(manifest.version).toBe(1);
      expect(firstPlants).toContain("31.893806");
      expect(firstPlants).toContain(privateSpot.rows[0].lat);
      expect(firstPlants).toContain(privateSpot.rows[0].lon);
      expect(firstPlants).not.toContain(String(slipperSpot.lat));
      expect(firstPlants).not.toContain(String(slipperSpot.lon));
      expect(firstPlants).toContain(privateSpot.rows[0].lat.replace(/0+$/, "").replace(/\.$/, ""));
      expect(firstPlants).not.toContain("Casey Owner");
      expect(firstPlants).not.toContain("private patio");
      expect(firstPlants).not.toContain("owner_ok");
      expect(firstPlants).not.toMatch(/Approximate/);

      const datura = JSON.parse(firstPlants).find(
        (plant: { id: string }) => plant.id === "sacred-datura",
      );
      const again = JSON.parse(secondPlants).find(
        (plant: { id: string }) => plant.id === "sacred-datura",
      );
      expect(datura.locations[0]).toMatchObject({
        lat: Number(privateSpot.rows[0].lat),
        lon: Number(privateSpot.rows[0].lon),
        private_yard: true,
        note: "West of Quail Creek, Sahuarita AZ",
      });
      expect(datura.locations[0]).not.toHaveProperty("approximate");
      expect(again.locations).toEqual(datura.locations);
      const releasedPhoto = readFileSync(path.join(outDir, "v1", "photos", "ocotillo_1_habit.jpg"));
      expect(releasedPhoto.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
      expect(releasedPhoto.includes(Buffer.from("Exif\0\0"))).toBe(false);

      const releases = await client.query<{ version: number; published_by: string }>(
        "select version, published_by from catalog_releases order by version",
      );
      expect(releases.rows).toEqual([
        { version: 1, published_by: "Eric Rosenberg" },
        { version: 2, published_by: "Eric Rosenberg" },
      ]);

      const still = await client.query<{ lat: string }>(
        `select lat::text from plant_locations where plant_id = 'sacred-datura'`,
      );
      expect(still.rows[0].lat).toBe(privateSpot.rows[0].lat);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("BE1-01 denies anon truncate when Supabase default grants are present", async () => {
    const name = `qc_be1_priv_${process.pid}`;
    execFileSync("dropdb", ["--if-exists", name], { stdio: "pipe" });
    execFileSync("createdb", [name], { stdio: "pipe" });
    const probe = new pg.Client({ host: socket, database: name });
    await probe.connect();
    try {
      await probe.query(`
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
        alter default privileges in schema public
          grant all on tables to anon, authenticated, service_role;
        alter default privileges in schema public
          grant all on functions to anon, authenticated, service_role;
      `);
      await applyMigrations(probe);
      await probe.query(
        `insert into plants (id, common_name) values ('ocotillo', 'Ocotillo')`,
      );
      await probe.query(
        `insert into plant_locations (plant_id, lat, lon, status, private_yard)
         values ('ocotillo', 31.893680, -110.943424, 'approved', false)`,
      );

      const asAnon = async (sql: string) => {
        await probe.query("set role anon");
        try {
          return await probe.query(sql);
        } finally {
          await probe.query("reset role");
        }
      };
      for (const sql of [
        "truncate plant_locations",
        "truncate photos",
        "truncate catalog_releases",
        "truncate plants cascade",
      ]) {
        await expect(asAnon(sql), sql).rejects.toThrow(/permission denied/i);
      }

      const visible = await probe.query("set role anon").then(() =>
        probe.query<{ lat: string }>(
          "select lat::text from plant_locations",
        ),
      );
      expect(visible.rows).toEqual([{ lat: "31.893680" }]);
      await probe.query("reset role");

      const execute = await probe.query<{ name: string }>(
        `select p.proname as name
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public'
           and has_function_privilege('anon', p.oid, 'execute')`,
      );
      expect(execute.rows).toEqual([]);
    } finally {
      await probe.end();
      execFileSync("dropdb", ["--if-exists", name], { stdio: "pipe" });
    }
  });

  it("STG-01 keeps plant timestamps and rls_auto_enable off the public roles", async () => {
    const stagingSql = readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql") && name !== "20261021140000_catalog_phase1.sql")
      .sort()
      .map((name) => readFileSync(path.join(migrationsDir, name), "utf8"))
      .join("\n");
    expect(stagingSql).toMatch(
      /revoke execute on function public\.rls_auto_enable\(\) from anon, authenticated, public/i,
    );

    const openName = `qc_stg01_open_${process.pid}`;
    const closedName = `qc_stg01_fn_${process.pid}`;
    for (const name of [openName, closedName]) {
      execFileSync("dropdb", ["--if-exists", name], { stdio: "pipe" });
      execFileSync("createdb", [name], { stdio: "pipe" });
    }
    const open = new pg.Client({ host: socket, database: openName });
    const closed = new pg.Client({ host: socket, database: closedName });
    await open.connect();
    await closed.connect();
    try {
      await applyMigrations(open);
      await open.query(`insert into plants (id, common_name) values ('ocotillo', 'Ocotillo')`);
      const readable = await open.query("set role anon").then(() =>
        open.query<{ id: string }>("select id from plants"),
      );
      expect(readable.rows).toEqual([{ id: "ocotillo" }]);
      await open.query("reset role");
      for (const role of ["anon", "authenticated"]) {
        await expect(
          open.query("set role " + role).then(() => open.query("select created_at from plants")),
          role,
        ).rejects.toThrow(/permission denied/i);
        await open.query("reset role");
        await expect(
          open.query("set role " + role).then(() => open.query("select updated_at from plants")),
          role,
        ).rejects.toThrow(/permission denied/i);
        await open.query("reset role");
      }

      await closed.query(`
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
        create function public.rls_auto_enable()
        returns void
        language sql
        as 'select 1';
        grant execute on function public.rls_auto_enable() to anon, authenticated, public;
      `);
      await applyMigrations(closed);
      const privileges = await closed.query<{
        anon: boolean;
        authenticated: boolean;
        public: boolean;
      }>(`
        select
          has_function_privilege('anon', 'public.rls_auto_enable()', 'execute') as anon,
          has_function_privilege('authenticated', 'public.rls_auto_enable()', 'execute') as authenticated,
          has_function_privilege('public', 'public.rls_auto_enable()', 'execute') as public
      `);
      expect(privileges.rows[0]).toEqual({ anon: false, authenticated: false, public: false });
    } finally {
      await open.end();
      await closed.end();
      execFileSync("dropdb", ["--if-exists", openName], { stdio: "pipe" });
      execFileSync("dropdb", ["--if-exists", closedName], { stdio: "pipe" });
    }
  });

  it("BE1-14 keeps derived spot ids stable and publishes the curator's 13 spots", async () => {
    const curator = curatorElevenPlants();
    const options = { statusWhenMissing: "pending" as const, approveAllNonYard: true };
    await importCatalog(client, curator, options);
    const first = await client.query<{ id: string }>(
      "select id from plant_locations order by id",
    );
    expect(first.rows.map((row) => row.id)).toEqual([
      "brittlebush-1",
      "desert-willow-1",
      "fairy-duster-1",
      "lantana-1",
      "lantana-2",
      "ocotillo-1",
      "ocotillo-2",
      "prickly-pear-1",
      "red-bird-of-paradise-1",
      "red-yucca-1",
      "sacred-datura-1",
      "slipper-plant-1",
      "tecoma-orange-jubilee-1",
    ]);

    await importCatalog(client, curator, options);
    const second = await client.query<{ id: string }>(
      "select id from plant_locations order by id",
    );
    expect(second.rows).toEqual(first.rows);

    const outDir = mkdtempSync(path.join(tmpdir(), "qc-curator-"));
    try {
      await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: () => Buffer.from(""),
      });
      const plants = JSON.parse(readFileSync(path.join(outDir, "v1", "plants.json"), "utf8")) as Array<{
        locations: Array<Record<string, unknown>>;
      }>;
      const spots = plants.flatMap((plant) => plant.locations);
      expect(spots).toHaveLength(13);
      expect(spots.every((spot) => typeof spot.lat === "number" && typeof spot.lon === "number")).toBe(true);
      expect(spots.every((spot) => String(spot.note).startsWith("Quail Creek, Sahuarita AZ; average of"))).toBe(
        true,
      );
      expect(JSON.stringify(spots)).not.toContain("approximate");
      expect(JSON.stringify(spots)).not.toContain("created_at");
      expect(JSON.stringify(spots)).not.toContain("updated_at");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("BE1-15 stores species_unconfirmed and does not overwrite a hand-edited note", async () => {
    const catalog = [
      {
        id: "ocotillo",
        common_name: "Ocotillo",
        species_unconfirmed: true,
        locations: [
          {
            id: "ocotillo-1",
            lat: 31.1,
            lon: -110.1,
            note: "Quail Creek, Sahuarita AZ; average of 3 photos",
            private_note: "First private",
          },
        ],
      },
    ];
    await importCatalog(client, catalog, { statusWhenMissing: "pending", approveIds: ["ocotillo-1"] });
    const stored = await client.query<{
      species_unconfirmed: boolean;
      public_note: string | null;
      private_note: string | null;
    }>(
      `select species_unconfirmed, public_note, private_note
       from plant_locations where id = 'ocotillo-1'`,
    );
    expect(stored.rows[0]).toEqual({
      species_unconfirmed: true,
      public_note: "Quail Creek, Sahuarita AZ; average of 3 photos",
      private_note: "First private",
    });

    await client.query(
      `update plant_locations
       set public_note = 'Hand edited public', private_note = 'Hand edited private'
       where id = 'ocotillo-1'`,
    );
    await importCatalog(
      client,
      [
        {
          id: "ocotillo",
          common_name: "Ocotillo",
          species_unconfirmed: true,
          locations: [
            {
              id: "ocotillo-1",
              lat: 31.1,
              lon: -110.1,
              note: "Quail Creek, Sahuarita AZ; average of 9 photos",
              private_note: "Replacement private",
            },
          ],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    const kept = await client.query<{ public_note: string; private_note: string }>(
      "select public_note, private_note from plant_locations where id = 'ocotillo-1'",
    );
    expect(kept.rows[0]).toEqual({
      public_note: "Hand edited public",
      private_note: "Hand edited private",
    });

    await client.query(
      `update plant_locations set public_note = '   ', private_note = null where id = 'ocotillo-1'`,
    );
    await importCatalog(client, catalog, { statusWhenMissing: "pending" });
    const filled = await client.query<{ public_note: string; private_note: string }>(
      "select public_note, private_note from plant_locations where id = 'ocotillo-1'",
    );
    expect(filled.rows[0]).toEqual({
      public_note: "Quail Creek, Sahuarita AZ; average of 3 photos",
      private_note: "First private",
    });

    const outDir = mkdtempSync(path.join(tmpdir(), "qc-species-"));
    try {
      await client.query(
        `update plant_locations
         set status = 'approved', public_note = 'Quail Creek, Sahuarita AZ; average of 3 photos'
         where id = 'ocotillo-1'`,
      );
      await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: () => Buffer.from(""),
      });
      const plants = JSON.parse(readFileSync(path.join(outDir, "v1", "plants.json"), "utf8")) as Array<{
        id: string;
        locations: Array<Record<string, unknown>>;
      }>;
      const spot = plants.find((plant) => plant.id === "ocotillo")?.locations[0];
      expect(spot).toMatchObject({
        species_unconfirmed: true,
        note: "Quail Creek, Sahuarita AZ; average of 3 photos",
      });
      expect(JSON.stringify(plants)).not.toContain("First private");
      expect(JSON.stringify(plants)).not.toContain("Species unconfirmed.");
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("BE1-16 warns on a yard import and hides yard spots until the publish flag is on", async () => {
    const comments = await client.query<{ private_yard: string | null; owner_ok_at: string | null }>(
      `select
         col_description('public.plant_locations'::regclass, (
           select attnum from pg_attribute
           where attrelid = 'public.plant_locations'::regclass and attname = 'private_yard'
         )) as private_yard,
         col_description('public.plant_locations'::regclass, (
           select attnum from pg_attribute
           where attrelid = 'public.plant_locations'::regclass and attname = 'owner_ok_at'
         )) as owner_ok_at`,
    );
    for (const column of [comments.rows[0]?.private_yard, comments.rows[0]?.owner_ok_at]) {
      expect(column).toContain(YARD_EXACT_SPOT_HEADING);
      expect(column).toContain(YARD_EXACT_SPOT_BODY);
      for (const paragraph of YARD_EXACT_SPOT_PARAGRAPHS) {
        expect(column).toContain(paragraph);
      }
    }

    const flag = await client.query<{ yard_spots_publishable: boolean }>(
      "select yard_spots_publishable from catalog_settings",
    );
    expect(flag.rows[0]?.yard_spots_publishable).toBe(false);

    const logs: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
    });
    try {
      await importCatalog(
        client,
        [
          {
            id: "yard",
            common_name: "Yard",
            locations: [{ id: "yard-1", lat: 31.2, lon: -110.2, private_yard: true, note: "By the patio" }],
          },
        ],
        { statusWhenMissing: "pending" },
      );
    } finally {
      spy.mockRestore();
    }
    const printed = logs.join("\n");
    expect(printed).toContain(YARD_EXACT_SPOT_HEADING);
    expect(printed).toContain(YARD_EXACT_SPOT_BODY);

    await client.query(
      `update plant_locations
       set status = 'approved', owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where plant_id = 'yard'`,
    );
    const outDir = mkdtempSync(path.join(tmpdir(), "qc-yard-flag-"));
    try {
      await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: () => Buffer.from(""),
      });
      const hidden = readFileSync(path.join(outDir, "v1", "plants.json"), "utf8");
      expect(hidden).not.toContain("31.2");
      expect(hidden).not.toContain("-110.2");

      await client.query("update catalog_settings set yard_spots_publishable = true");
      await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T13:00:00.000Z",
        readPhoto: () => Buffer.from(""),
      });
      const shown = JSON.parse(readFileSync(path.join(outDir, "v2", "plants.json"), "utf8")) as Array<{
        locations: Array<Record<string, unknown>>;
      }>;
      expect(shown.flatMap((plant) => plant.locations)).toEqual([
        expect.objectContaining({ lat: 31.2, lon: -110.2, private_yard: true }),
      ]);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("BE1-18 rejects a future or unnamed owner OK and clears it when an approved spot moves", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard'), ('path', 'Path')`);
    await expect(
      client.query(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
         values ('yard', 31.2, -110.2, 'approved', true, '2999-01-01T00:00:00Z', 'Casey Owner')`,
      ),
    ).rejects.toThrow(/future/i);
    await expect(
      client.query(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
         values ('yard', 31.2, -110.2, 'approved', true, '2020-01-01T00:00:00Z', '   ')`,
      ),
    ).rejects.toThrow(/owner_ok_by/i);

    await client.query(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
       values ('yard', 31.2, -110.2, 'approved', true, '2020-01-01T00:00:00Z', 'Casey Owner')`,
    );
    const moved = await client.query<{ status: string; owner_ok_at: string | null; owner_ok_by: string | null }>(
      `update plant_locations
       set lat = 31.21, status = 'approved', owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where plant_id = 'yard'
       returning status, owner_ok_at::text, owner_ok_by`,
    );
    expect(moved.rows[0]).toEqual({ status: "pending", owner_ok_at: null, owner_ok_by: null });

    await client.query(
      `insert into plant_locations (plant_id, lat, lon, status)
       values ('path', 31.4, -110.4, 'approved')`,
    );
    const pathMoved = await client.query<{ status: string }>(
      `update plant_locations set lon = -110.41 where plant_id = 'path' returning status`,
    );
    expect(pathMoved.rows[0]?.status).toBe("pending");

    await client.query(
      `update plant_locations
       set status = 'approved', owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where plant_id = 'yard'`,
    );
    const still = await client.query<{ status: string; owner_ok_by: string | null }>(
      `update plant_locations set accuracy = 'photo GPS' where plant_id = 'yard'
       returning status, owner_ok_by`,
    );
    expect(still.rows[0]).toEqual({ status: "approved", owner_ok_by: "Casey Owner" });
  });

  it("BE1-19 hides yard rows from anon while yard_spots_publishable is false", async () => {
    await client.query(
      `insert into plants (id, common_name) values ('ocotillo', 'Ocotillo'), ('yard', 'Yard')`,
    );
    await client.query(
      `insert into plant_locations (plant_id, lat, lon, status, private_yard)
       values ('ocotillo', 31.893680, -110.943424, 'approved', false)`,
    );
    await client.query(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
       values (
         'yard', 31.500000, -110.500000, 'approved', true,
         '2026-10-21T15:00:00Z', 'Casey Owner'
       )`,
    );

    const hidden = await asRole("anon", () =>
      client.query<{ private_yard: boolean }>(
        "select private_yard from plant_locations order by lat",
      ),
    );
    expect(hidden.rows).toEqual([{ private_yard: false }]);

    await client.query("update catalog_settings set yard_spots_publishable = true");
    const shown = await asRole("anon", () =>
      client.query<{ private_yard: boolean }>(
        "select private_yard from plant_locations order by private_yard",
      ),
    );
    expect(shown.rows).toEqual([{ private_yard: false }, { private_yard: true }]);
  });

  it("BE1-20 does not approve a spot the database already marks as a private yard", async () => {
    await importCatalog(
      client,
      [
        {
          id: "yard",
          common_name: "Yard",
          locations: [{ id: "yard-1", lat: 31.2, lon: -110.2, private_yard: true }],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    await client.query(
      `update plant_locations
       set owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where id = 'yard-1'`,
    );

    await importCatalog(
      client,
      [
        {
          id: "yard",
          common_name: "Yard",
          locations: [{ id: "yard-1", lat: 31.2, lon: -110.2, note: "Still the patio" }],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4, note: "By the path" }],
        },
      ],
      { statusWhenMissing: "pending", approveAllNonYard: true },
    );

    const rows = await client.query<{ id: string; status: string; private_yard: boolean }>(
      "select id, status, private_yard from plant_locations order by id",
    );
    expect(rows.rows).toEqual([
      { id: "path-1", status: "approved", private_yard: false },
      { id: "yard-1", status: "pending", private_yard: true },
    ]);
  });

  it("BE1-21 keeps a fixed spot id when a new spot is inserted ahead of it", async () => {
    const east = {
      id: "lantana-east",
      lat: 31.2,
      lon: -110.2,
      date: "2026-10-10",
      note: "East of the path",
    };
    await importCatalog(
      client,
      [{ id: "lantana", common_name: "Lantana", locations: [east] }],
      { statusWhenMissing: "pending" },
    );
    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-west", lat: 31.1, lon: -110.1, date: "2026-10-11", note: "West of the path" },
            east,
          ],
        },
      ],
      { statusWhenMissing: "pending" },
    );

    const rows = await client.query<{ id: string; lat: string; recorded_on: string }>(
      "select id, lat::text, recorded_on::text from plant_locations order by id",
    );
    expect(rows.rows).toEqual([
      { id: "lantana-east", lat: "31.200000", recorded_on: "2026-10-10" },
      { id: "lantana-west", lat: "31.100000", recorded_on: "2026-10-11" },
    ]);
  });

  it("BE1-24 keeps a database yard when the source says private_yard false", async () => {
    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-1", lat: 31.893794, lon: -110.942873, private_yard: true },
          ],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    await client.query(
      `update plant_locations
       set owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where id = 'lantana-1'`,
    );

    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-1", lat: 31.893794, lon: -110.942873, private_yard: false },
          ],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4 }],
        },
      ],
      { statusWhenMissing: "pending", approveAllNonYard: true },
    );

    const kept = await client.query<{ id: string; status: string; private_yard: boolean }>(
      "select id, status, private_yard from plant_locations order by id",
    );
    expect(kept.rows).toEqual([
      { id: "lantana-1", status: "pending", private_yard: true },
      { id: "path-1", status: "approved", private_yard: false },
    ]);

    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-1", lat: 31.893794, lon: -110.942873, private_yard: false },
          ],
        },
      ],
      { statusWhenMissing: "pending", clearYardIds: ["lantana-1"] },
    );
    const cleared = await client.query<{ status: string; private_yard: boolean }>(
      "select status, private_yard from plant_locations where id = 'lantana-1'",
    );
    expect(cleared.rows[0]).toEqual({ status: "pending", private_yard: false });
  });

  it("BE1-27 leaves a cleared yard pending when approve-all runs in the same import", async () => {
    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-1", lat: 31.893794, lon: -110.942873, private_yard: true },
          ],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    await client.query(
      `update plant_locations
       set status = 'approved', owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where id = 'lantana-1'`,
    );

    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [{ id: "lantana-1", lat: 31.893794, lon: -110.942873 }],
        },
        {
          id: "path",
          common_name: "Path",
          locations: [{ id: "path-1", lat: 31.4, lon: -110.4 }],
        },
      ],
      { statusWhenMissing: "pending", approveAllNonYard: true, clearYardIds: ["lantana-1"] },
    );

    const rows = await client.query<{
      id: string;
      status: string;
      private_yard: boolean;
      owner_ok_at: string | null;
      owner_ok_by: string | null;
    }>(
      `select id, status, private_yard, owner_ok_at::text, owner_ok_by
       from plant_locations order by id`,
    );
    expect(rows.rows).toEqual([
      {
        id: "lantana-1",
        status: "pending",
        private_yard: false,
        owner_ok_at: null,
        owner_ok_by: null,
      },
      {
        id: "path-1",
        status: "approved",
        private_yard: false,
        owner_ok_at: null,
        owner_ok_by: null,
      },
    ]);
  });

  it("BE1-28 rejects a duplicate spot id and an id that already belongs to another plant", async () => {
    await importCatalog(
      client,
      [
        {
          id: "keep",
          common_name: "Keep",
          summary: "Stay",
          locations: [{ id: "keep-1", lat: 31.1, lon: -110.1 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );

    await expect(
      importCatalog(
        client,
        [
          {
            id: "keep",
            common_name: "Keep",
            summary: "Changed",
            locations: [{ id: "keep-1", lat: 31.1, lon: -110.1 }],
          },
          {
            id: "dup",
            common_name: "Dup",
            locations: [
              { id: "shared-1", lat: 31.3, lon: -110.3 },
              { id: "shared-1", lat: 31.4, lon: -110.4 },
            ],
          },
        ],
        { statusWhenMissing: "pending" },
      ),
    ).rejects.toThrow(/shared-1/);

    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [{ id: "lantana-1", lat: 31.2, lon: -110.2 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    await expect(
      importCatalog(
        client,
        [
          {
            id: "ocotillo",
            common_name: "Ocotillo",
            summary: "Should roll back",
            locations: [{ id: "lantana-1", lat: 31.9, lon: -110.9 }],
          },
        ],
        { statusWhenMissing: "pending" },
      ),
    ).rejects.toThrow(/lantana-1/);

    const plants = await client.query<{ id: string; summary: string | null }>(
      "select id, summary from plants order by id",
    );
    expect(plants.rows).toEqual([
      { id: "keep", summary: "Stay" },
      { id: "lantana", summary: null },
    ]);
    const spots = await client.query<{ id: string; plant_id: string; lat: string }>(
      "select id, plant_id, lat::text from plant_locations order by id",
    );
    expect(spots.rows).toEqual([
      { id: "keep-1", plant_id: "keep", lat: "31.100000" },
      { id: "lantana-1", plant_id: "lantana", lat: "31.200000" },
    ]);
  });

  it("BE1-25 updates a moved spot by id and sends it back to pending", async () => {
    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [{ id: "lantana-1", lat: 31.2, lon: -110.2, date: "2026-10-10" }],
        },
      ],
      { statusWhenMissing: "pending", approveIds: ["lantana-1"] },
    );
    await client.query(
      `update plant_locations
       set owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where id = 'lantana-1'`,
    );

    await importCatalog(
      client,
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [{ id: "lantana-1", lat: 31.21, lon: -110.22, date: "2026-10-10" }],
        },
      ],
      { statusWhenMissing: "pending" },
    );

    const rows = await client.query<{
      id: string;
      lat: string;
      lon: string;
      status: string;
      owner_ok_at: string | null;
      owner_ok_by: string | null;
    }>(
      `select id, lat::text, lon::text, status, owner_ok_at::text, owner_ok_by
       from plant_locations order by id`,
    );
    expect(rows.rows).toEqual([
      {
        id: "lantana-1",
        lat: "31.210000",
        lon: "-110.220000",
        status: "pending",
        owner_ok_at: null,
        owner_ok_by: null,
      },
    ]);
  });

  it("BE1-22 clears owner OK when a pending spot's coordinates change", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    await client.query(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by)
       values ('yard', 31.2, -110.2, 'pending', true, '2020-01-01T00:00:00Z', 'Casey Owner')`,
    );
    const moved = await client.query<{ status: string; owner_ok_at: string | null; owner_ok_by: string | null }>(
      `update plant_locations
       set lon = -110.21, owner_ok_at = '2020-01-01T00:00:00Z', owner_ok_by = 'Casey Owner'
       where plant_id = 'yard'
       returning status, owner_ok_at::text, owner_ok_by`,
    );
    expect(moved.rows[0]).toEqual({ status: "pending", owner_ok_at: null, owner_ok_by: null });
  });

  it("keeps private notes and spot dates off the public role", async () => {
    await client.query(`insert into plants (id, common_name) values ('ocotillo', 'Ocotillo')`);
    await client.query(
      `insert into plant_locations (id, plant_id, lat, lon, status, public_note, species_unconfirmed)
       values ('ocotillo-1', 'ocotillo', 31.1, -110.1, 'approved', 'Quail Creek, Sahuarita AZ; average of 3 photos', true)`,
    );
    const visible = await asRole("anon", () =>
      client.query<{ public_note: string; species_unconfirmed: boolean }>(
        "select public_note, species_unconfirmed from plant_locations",
      ),
    );
    expect(visible.rows).toEqual([
      {
        public_note: "Quail Creek, Sahuarita AZ; average of 3 photos",
        species_unconfirmed: true,
      },
    ]);
    await expect(asRole("anon", () => client.query("select private_note from plant_locations"))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(asRole("anon", () => client.query("select created_at from plant_locations"))).rejects.toThrow(
      /permission denied/i,
    );
    await expect(asRole("anon", () => client.query("select updated_at from plant_locations"))).rejects.toThrow(
      /permission denied/i,
    );
  });

  it("lets the service role read pending spots that the public role cannot", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    await client.query(
      `insert into plant_locations (plant_id, lat, lon, status)
       values ('yard', 31.111111, -110.222222, 'pending')`,
    );
    const service = await asRole("service_role", () =>
      client.query("select status from plant_locations"),
    );
    expect(service.rows).toEqual([{ status: "pending" }]);
  });
});
