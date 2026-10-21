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

function metersBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const earth = 6371000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.asin(Math.sqrt(a));
}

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
         (plant_id, lat, lon, status, private_yard, private_display)
       values ('yard', 31.500000, -110.500000, 'approved', true, 'blur')`,
    );
    await client.query(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display)
       values ('yard', 31.600000, -110.600000, 'approved', true, 'hide')`,
    );

    const visible = await asRole("anon", async () => {
      const rows = await client.query<{ lat: string; lon: string }>(
        "select lat::text, lon::text from plant_locations order by lat",
      );
      return rows.rows;
    });
    expect(visible).toEqual([{ lat: "31.893680", lon: "-110.943424" }]);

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

  it("stores one blurred point and keeps it when only the note changes", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const inserted = await client.query<{
      blurred_lat: string;
      blurred_lon: string;
      blur_radius_m: string;
    }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display)
       values ('yard', 31.200000, -110.200000, 'approved', true, 'blur')
       returning blurred_lat::text, blurred_lon::text, blur_radius_m::text`,
    );
    const blurredLat = Number(inserted.rows[0].blurred_lat);
    const blurredLon = Number(inserted.rows[0].blurred_lon);
    expect(Number(inserted.rows[0].blur_radius_m)).toBeGreaterThanOrEqual(50);
    expect(Number(inserted.rows[0].blur_radius_m)).toBeLessThanOrEqual(100);
    expect(blurredLat).not.toBe(31.2);
    expect(metersBetween(31.2, -110.2, blurredLat, blurredLon)).toBeGreaterThanOrEqual(49);
    expect(metersBetween(31.2, -110.2, blurredLat, blurredLon)).toBeLessThanOrEqual(101);

    await client.query(
      `update plant_locations
       set note = 'moved the private record'
       where plant_id = 'yard'`,
    );
    const after = await client.query<{ blurred_lat: string; blurred_lon: string }>(
      `select blurred_lat::text, blurred_lon::text from plant_locations where plant_id = 'yard'`,
    );
    expect(after.rows[0]).toEqual({
      blurred_lat: inserted.rows[0].blurred_lat,
      blurred_lon: inserted.rows[0].blurred_lon,
    });

    const hidden = await asRole("anon", () =>
      client.query("select lat::text from plant_locations where plant_id = 'yard'"),
    );
    expect(hidden.rows).toEqual([]);
  });

  it("keeps a blurred point that was supplied and hides a yard when no choice is stored", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const kept = await client.query<{ blurred_lat: string; private_display: string }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
       values ('yard', 31.200000, -110.200000, 'approved', true, 'blur', 31.200674, -110.200000)
       returning blurred_lat::text, private_display`,
    );
    expect(kept.rows[0]).toEqual({ blurred_lat: "31.200674", private_display: "blur" });

    const hidden = await client.query<{ private_display: string; blurred_lat: string | null }>(
      `insert into plant_locations (plant_id, lat, lon, status, private_yard)
       values ('yard', 31.300000, -110.300000, 'approved', true)
       returning private_display, blurred_lat::text`,
    );
    expect(hidden.rows[0]).toEqual({ private_display: "hide", blurred_lat: null });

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
       set status = 'pending', private_yard = true, private_display = 'blur'
       where plant_id = 'sacred-datura'`,
    );
    const stored = await client.query<{ blurred_lat: string }>(
      `select blurred_lat::text from plant_locations where plant_id = 'sacred-datura'`,
    );
    expect(stored.rows[0].blurred_lat).toBeTruthy();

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

    const after = await client.query<{ status: string; blurred_lat: string; summary: string }>(
      `select loc.status, loc.blurred_lat::text, plants.summary
       from plant_locations loc
       join plants on plants.id = loc.plant_id
       where loc.plant_id = 'sacred-datura'
          or plants.id = 'tecoma-orange-jubilee'`,
    );
    const datura = after.rows.find((row) => row.blurred_lat);
    const orange = after.rows.find((row) => row.summary === "Updated summary for the test.");
    expect(datura).toMatchObject({
      status: "pending",
      blurred_lat: stored.rows[0].blurred_lat,
    });
    expect(orange?.summary).toBe("Updated summary for the test.");
  });

  it("publishes a versioned public copy without private or pending coordinates", async () => {
    await importCatalog(client, bundledPlants, { statusWhenMissing: "approved" });
    await client.query(
      `update plant_locations
       set private_yard = true, private_display = 'blur', status = 'approved'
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
      blurred_lat: string;
      blurred_lon: string;
      blur_radius_m: string;
    }>(
      `select lat::text, lon::text, blurred_lat::text, blurred_lon::text, blur_radius_m::text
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
      expect(firstPlants).not.toContain(privateSpot.rows[0].lat);
      expect(firstPlants).not.toContain(privateSpot.rows[0].lon);
      expect(firstPlants).not.toContain(String(slipperSpot.lat));
      expect(firstPlants).not.toContain(String(slipperSpot.lon));
      expect(firstPlants).toContain(privateSpot.rows[0].blurred_lat.replace(/0+$/, "").replace(/\.$/, ""));

      const datura = JSON.parse(firstPlants).find(
        (plant: { id: string }) => plant.id === "sacred-datura",
      );
      const again = JSON.parse(secondPlants).find(
        (plant: { id: string }) => plant.id === "sacred-datura",
      );
      expect(datura.locations).toEqual([
        {
          lat: Number(privateSpot.rows[0].blurred_lat),
          lon: Number(privateSpot.rows[0].blurred_lon),
          approximate: true,
          accuracy: "Approximate, within 100 meters",
        },
      ]);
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

      const still = await client.query<{ blurred_lat: string }>(
        `select blurred_lat::text from plant_locations where plant_id = 'sacred-datura'`,
      );
      expect(still.rows[0].blurred_lat).toBe(privateSpot.rows[0].blurred_lat);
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

      const execute = await probe.query<{ can: boolean }>(
        `select has_function_privilege('anon', 'catalog_blur_radius_m()', 'execute') as can`,
      );
      expect(execute.rows[0].can).toBe(false);
    } finally {
      await probe.end();
      execFileSync("dropdb", ["--if-exists", name], { stdio: "pipe" });
    }
  });

  it("BE1-04 keeps the first blurred point when the spot is hidden and shown again", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const first = await client.query<{ blurred_lat: string; blurred_lon: string }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display)
       values ('yard', 31.920000, -110.970000, 'approved', true, 'blur')
       returning blurred_lat::text, blurred_lon::text`,
    );
    for (let toggle = 0; toggle < 5; toggle += 1) {
      await client.query(
        `update plant_locations set private_display = 'hide' where lat = 31.920000`,
      );
      await client.query(
        `update plant_locations set private_display = 'blur' where lat = 31.920000`,
      );
    }
    const after = await client.query<{ blurred_lat: string; blurred_lon: string }>(
      `select blurred_lat::text, blurred_lon::text
       from plant_locations where lat = 31.920000`,
    );
    expect(after.rows[0]).toEqual(first.rows[0]);
  });

  it("BE1-04 places blurred points somewhere from 50 to 100 meters, not on a fixed ring", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const radii: number[] = [];
    for (let index = 0; index < 12; index += 1) {
      const lat = 31.2 + index * 0.01;
      const row = await client.query<{
        blur_radius_m: string;
        blurred_lat: string;
        blurred_lon: string;
      }>(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, private_display)
         values ('yard', $1, -110.200000, 'approved', true, 'blur')
         returning blur_radius_m::text, blurred_lat::text, blurred_lon::text`,
        [lat],
      );
      const distance = metersBetween(
        lat,
        -110.2,
        Number(row.rows[0].blurred_lat),
        Number(row.rows[0].blurred_lon),
      );
      radii.push(Number(row.rows[0].blur_radius_m));
      expect(distance).toBeGreaterThanOrEqual(49);
      expect(distance).toBeLessThanOrEqual(101);
    }
    expect(Math.min(...radii)).toBeLessThan(90);
    expect(Math.max(...radii)).toBeLessThanOrEqual(100);
  });

  it("BE1-05 recomputes the blur when the exact spot moves", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const first = await client.query<{ blurred_lat: string; blurred_lon: string }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display)
       values ('yard', 31.900004, -110.980000, 'approved', true, 'blur')
       returning blurred_lat::text, blurred_lon::text`,
    );
    await client.query(
      `update plant_locations set note = 'same place' where lat = 31.900004`,
    );
    const noted = await client.query<{ blurred_lat: string; blurred_lon: string }>(
      `select blurred_lat::text, blurred_lon::text from plant_locations where lat = 31.900004`,
    );
    expect(noted.rows[0]).toEqual(first.rows[0]);

    await client.query(`update plant_locations set lat = 31.950004 where lat = 31.900004`);
    const moved = await client.query<{ lat: string; blurred_lat: string; blurred_lon: string }>(
      `select lat::text, blurred_lat::text, blurred_lon::text
       from plant_locations where plant_id = 'yard'`,
    );
    expect(moved.rows[0].lat).toBe("31.950004");
    expect(moved.rows[0].blurred_lat).not.toBe(first.rows[0].blurred_lat);
    const distance = metersBetween(
      31.950004,
      -110.98,
      Number(moved.rows[0].blurred_lat),
      Number(moved.rows[0].blurred_lon),
    );
    expect(distance).toBeGreaterThanOrEqual(49);
    expect(distance).toBeLessThanOrEqual(101);
  });

  it("BE1-12 publishes the configured blur maximum, not the stored distance", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    const stored = await client.query<{ blur_radius_m: string }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
       values ('yard', 31.200000, -110.200000, 'approved', true, 'blur', 31.200674, -110.200000)
       returning blur_radius_m::text`,
    );
    const storedRadius = stored.rows[0].blur_radius_m;
    expect(Number(storedRadius)).not.toBe(250);

    await client.query(
      `create or replace function catalog_blur_radius_m()
       returns numeric language sql immutable
       as $$ select 250::numeric $$`,
    );
    const outDir = mkdtempSync(path.join(tmpdir(), "qc-blur-max-"));
    try {
      await publishCatalog(client, {
        outDir,
        publishedBy: "Eric Rosenberg",
        publishedAt: "2026-10-21T12:00:00.000Z",
        readPhoto: (file) => Buffer.from(file),
      });
      const plantsJson = readFileSync(path.join(outDir, "v1", "plants.json"), "utf8");
      const yard = JSON.parse(plantsJson).find((plant: { id: string }) => plant.id === "yard");
      expect(yard.locations).toEqual([
        {
          lat: 31.200674,
          lon: -110.2,
          approximate: true,
          accuracy: "Approximate, within 250 meters",
        },
      ]);
      expect(plantsJson).not.toContain(storedRadius);
      expect(plantsJson).not.toContain("within 100 meters");
      expect(plantsJson).not.toMatch(/about \d+/);
    } finally {
      rmSync(outDir, { recursive: true, force: true });
      await client.query(
        `create or replace function catalog_blur_radius_m()
         returns numeric language sql immutable
         as $$ select 100::numeric $$`,
      );
    }
  });

  it("BE1-10 rejects a supplied blur farther than 100 meters and stores the measured distance", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    await expect(
      client.query(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
         values ('yard', 31.200000, -110.200000, 'approved', true, 'blur', 31.245000, -110.200000)`,
      ),
    ).rejects.toThrow(/100 meters/);

    const kept = await client.query<{
      blurred_lat: string;
      blurred_lon: string;
      blur_radius_m: string;
    }>(
      `insert into plant_locations
         (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
       values ('yard', 31.200000, -110.200000, 'approved', true, 'blur', 31.200674, -110.200000)
       returning blurred_lat::text, blurred_lon::text, blur_radius_m::text`,
    );
    const measured = metersBetween(31.2, -110.2, 31.200674, -110.2);
    expect(kept.rows[0].blurred_lat).toBe("31.200674");
    expect(kept.rows[0].blurred_lon).toBe("-110.200000");
    expect(kept.rows[0].blur_radius_m).not.toBeNull();
    expect(Number(kept.rows[0].blur_radius_m)).toBeCloseTo(measured, 1);
    expect(Number(kept.rows[0].blur_radius_m)).toBeGreaterThan(50);
    expect(Number(kept.rows[0].blur_radius_m)).toBeLessThanOrEqual(100);
  });

  it("BE1-06 rejects a blurred point closer than 50 meters", async () => {
    await client.query(`insert into plants (id, common_name) values ('yard', 'Yard')`);
    await expect(
      client.query(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
         values ('yard', 31.910000, -110.990000, 'approved', true, 'blur', 31.910000, -110.990000)`,
      ),
    ).rejects.toThrow(/50 meters/);
    await expect(
      client.query(
        `insert into plant_locations
           (plant_id, lat, lon, status, private_yard, private_display, blurred_lat, blurred_lon)
         values ('yard', 31.910000, -110.990000, 'approved', true, 'blur', 31.910090, -110.990000)`,
      ),
    ).rejects.toThrow(/50 meters/);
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
