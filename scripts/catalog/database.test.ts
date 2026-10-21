import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import bundled from "../../catalog/plants.json";
import { importCatalog } from "./importCatalog";
import { publishCatalog } from "./publishCatalog";

const here = path.dirname(fileURLToPath(import.meta.url));
const migrationPath = path.resolve(
  here,
  "../../supabase/migrations/20261021140000_catalog_phase1.sql",
);
// Local Postgres only. The OS user needs a role that can createdb.
// Peer auth through this socket. See supabase/README.md, "Checking this on a computer".
const socket = "/var/run/postgresql";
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
  await client.query(readFileSync(migrationPath, "utf8"));
}, 20000);

afterAll(async () => {
  if (client) await client.end();
  if (databaseName) execFileSync("dropdb", ["--if-exists", databaseName], { stdio: "pipe" });
});

beforeEach(async () => {
  await client.query("reset role");
  await client.query("truncate plant_locations, photos, plants, catalog_releases");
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
         (plant_id, lat, lon, status, private_yard, owner_ok_at, owner_ok_by, note)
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
    expect(visible).toEqual([
      { lat: "31.500000", lon: "-110.500000" },
      { lat: "31.893680", lon: "-110.943424" },
    ]);
    await expect(
      asRole("anon", () => client.query("select owner_ok_by from plant_locations")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("anon", () => client.query("select owner_ok_at from plant_locations")),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asRole("anon", () => client.query("select note from plant_locations")),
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
    const first = await client.query<{ id: string; status: string; note: string | null }>(
      `select id, status, note from plant_locations order by lat`,
    );
    expect(first.rows).toEqual([
      { id: "spot-keep", status: "approved", note: "Path Species unconfirmed." },
      { id: "spot-wait", status: "pending", note: "Species unconfirmed." },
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
           note = 'By the private patio'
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
      const first = await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: (file) => Buffer.from(file),
      });
      const second = await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-22T12:00:00.000Z",
        readPhoto: (file) => Buffer.from(file),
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
        approximate: false,
        private_yard: true,
      });
      expect(datura.locations[0].note).toBeUndefined();
      expect(again.locations).toEqual(datura.locations);
      expect(
        readFileSync(path.join(outDir, "v1", "photos", "ocotillo_1_habit.jpg"), "utf8"),
      ).toBe("ocotillo_1_habit.jpg");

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
      await probe.query(readFileSync(migrationPath, "utf8"));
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
