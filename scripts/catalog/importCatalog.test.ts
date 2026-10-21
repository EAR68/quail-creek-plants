import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planCatalogImport } from "./importCatalog";
import bundled from "../../catalog/plants.json";

const bundledPlants = bundled as Array<Record<string, unknown>>;

describe("planCatalogImport", () => {
  it("copies the bundled catalog into plants, photos, and exact spots", () => {
    const plan = planCatalogImport(bundledPlants, { statusWhenMissing: "approved" });

    expect(plan.plants).toHaveLength(7);
    expect(plan.photos).toHaveLength(22);
    expect(plan.locations).toHaveLength(7);
    expect(plan.plants.map((plant) => plant.id).sort()).toEqual([
      "lantana",
      "ocotillo",
      "red-bird-of-paradise",
      "red-yucca",
      "sacred-datura",
      "slipper-plant",
      "tecoma-orange-jubilee",
    ]);

    const jubilee = plan.plants.find((plant) => plant.id === "tecoma-orange-jubilee");
    expect(jubilee?.commonName).toBe("Orange Jubilee (Orange Bells)");
    expect(jubilee?.dailyFacts?.length).toBeGreaterThan(0);
    expect(jubilee?.lookCloser?.length).toBeGreaterThan(0);

    const spot = plan.locations.find((location) => location.plantId === "tecoma-orange-jubilee");
    expect(spot).toMatchObject({
      lat: 31.893806,
      lon: -110.942689,
      status: "approved",
      statusSpecified: false,
      privateYard: false,
      privateYardSpecified: false,
      privateDisplay: null,
      privateDisplaySpecified: false,
      blurredLat: null,
      blurredLon: null,
      blurredSpecified: false,
      pathName: "North Oak Hill Lane",
    });
    expect(plan.locations.every((location) => location.blurredLat === null)).toBe(true);
    expect(plan.locations.every((location) => location.privateYard === false)).toBe(true);
  });

  it("keeps an explicit pending yard spot pending and does not invent a blur", () => {
    const plan = planCatalogImport(
      [
        {
          id: "yard-plant",
          common_name: "Yard Plant",
          locations: [
            {
              lat: 31.2,
              lon: -110.2,
              status: "pending",
              private_yard: true,
              private_display: "blur",
              note: "By the patio",
            },
          ],
        },
      ],
      { statusWhenMissing: "approved" },
    );

    expect(plan.locations[0]).toMatchObject({
      status: "pending",
      statusSpecified: true,
      privateYard: true,
      privateYardSpecified: true,
      privateDisplay: "blur",
      privateDisplaySpecified: true,
      blurredLat: null,
      blurredSpecified: false,
      note: "By the patio",
    });
  });

  it("can leave a new draft import pending when the file has no status", () => {
    const plan = planCatalogImport(
      [
        {
          id: "draft",
          common_name: "Draft",
          locations: [{ lat: 31.25, lon: -110.25 }],
        },
      ],
      { statusWhenMissing: "pending" },
    );

    expect(plan.locations[0]).toMatchObject({
      status: "pending",
      statusSpecified: false,
      privateYard: false,
    });
  });

  it("passes stored blurred coordinates through unchanged", () => {
    const source = [
      {
        id: "kept",
        common_name: "Kept",
        locations: [
          {
            lat: 31.2,
            lon: -110.2,
            private_yard: true,
            private_display: "blur",
            blurred_lat: 31.21,
            blurred_lon: -110.21,
          },
        ],
      },
    ];
    const first = planCatalogImport(source, { statusWhenMissing: "approved" });
    const second = planCatalogImport(source, { statusWhenMissing: "approved" });
    expect(first.locations[0]).toMatchObject({
      blurredLat: 31.21,
      blurredLon: -110.21,
      blurredSpecified: true,
    });
    expect(second.locations[0].blurredLat).toBe(first.locations[0].blurredLat);
    expect(second.locations[0].blurredLon).toBe(first.locations[0].blurredLon);
  });

  it("rejects a location status the database does not allow", () => {
    expect(() =>
      planCatalogImport(
        [
          {
            id: "bad",
            common_name: "Bad",
            locations: [{ lat: 1, lon: 2, status: "draft" }],
          },
        ],
        { statusWhenMissing: "approved" },
      ),
    ).toThrow(/pending/);
  });

  it("rejects a plant field the tables do not store", () => {
    expect(() =>
      planCatalogImport(
        [{ id: "odd", common_name: "Odd", surprise: true }],
        { statusWhenMissing: "approved" },
      ),
    ).toThrow(/surprise/);
  });
});

describe("import script", () => {
  it("stops when there is no database", () => {
    const result = spawnSync("npm", ["run", "import-catalog"], {
      cwd: path.resolve(process.cwd()),
      env: { ...process.env, DATABASE_URL: "" },
      encoding: "utf8",
    });
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toMatch(/no database/i);
  });

  it("BE1-02 launches catalog scripts with tsx so Node 20 can run them", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const name of ["import-catalog", "publish-catalog"]) {
      expect(pkg.scripts[name], name).toMatch(/\btsx\b/);
      expect(pkg.scripts[name], name).not.toMatch(/^node\s+\S+\.ts\b/);
    }
  });

  it("BE1-03 reads publish photos from assets/plants", () => {
    const source = readFileSync("scripts/catalog/publish-catalog.ts", "utf8");
    expect(source).not.toMatch(/assets\/photos/);
    expect(source).toMatch(/assets\/plants/);
    expect(existsSync("assets/plants/ocotillo_1_habit.jpg")).toBe(true);
  });

  it("BE1-08 documents how to run the local Postgres tests", () => {
    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).toMatch(/createdb/);
    expect(readme).toMatch(/createuser/);
    expect(readme).toMatch(/\/var\/run\/postgresql/);
    expect(readme).toMatch(/Phase 2/);
    expect(readme).toMatch(/approximate/i);
  });

  it("BE1-11 tells readers to use the installed Postgres version", () => {
    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).not.toMatch(/pg_ctlcluster 16/);
    expect(readme).toMatch(/postgresql-16/);
    expect(readme).toMatch(/installed version/i);
  });
});
