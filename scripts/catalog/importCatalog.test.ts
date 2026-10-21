import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseImportArgs, planCatalogImport } from "./importCatalog";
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
      pathName: "North Oak Hill Lane",
    });
    expect(plan.locations.every((location) => location.privateYard === false)).toBe(true);
    expect(spot).not.toHaveProperty("blurredLat");
    expect(spot).not.toHaveProperty("privateDisplay");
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
      note: "By the patio",
    });
    expect(plan.locations[0]).not.toHaveProperty("privateDisplay");
    expect(plan.locations[0]).not.toHaveProperty("blurredLat");
  });

  it("rejects blur fields the tables no longer store", () => {
    expect(() =>
      planCatalogImport(
        [
          {
            id: "yard-plant",
            common_name: "Yard Plant",
            locations: [{ lat: 31.2, lon: -110.2, private_display: "hide" }],
          },
        ],
        { statusWhenMissing: "approved" },
      ),
    ).toThrow(/private_display/);
    expect(() =>
      planCatalogImport(
        [
          {
            id: "yard-plant",
            common_name: "Yard Plant",
            locations: [{ lat: 31.2, lon: -110.2, blurred_lat: 31.21, blurred_lon: -110.21 }],
          },
        ],
        { statusWhenMissing: "approved" },
      ),
    ).toThrow(/blurred_lat/);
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

  it("imports every spot as pending unless its location id is approved", () => {
    const plan = planCatalogImport(
      [
        {
          id: "ocotillo",
          common_name: "Ocotillo",
          species_unconfirmed: true,
          locations: [
            { id: "spot-a", lat: 31.1, lon: -110.1, note: "By the path" },
            { id: "spot-b", lat: 31.2, lon: -110.2, status: "approved" },
          ],
        },
        {
          id: "confirmed",
          common_name: "Confirmed",
          "species-unconfirmed": false,
          locations: [{ id: "spot-c", lat: 31.3, lon: -110.3 }],
        },
      ],
      { statusWhenMissing: "pending", approveIds: ["spot-a"] },
    );

    expect(plan.locations.map((location) => location.status)).toEqual(["approved", "pending", "pending"]);
    expect(plan.locations[0]).toMatchObject({
      id: "spot-a",
      status: "approved",
      note: "By the path Species unconfirmed.",
    });
    expect(plan.locations[1].note).toBe("Species unconfirmed.");
    expect(plan.locations[2].note).toBeNull();
    expect(plan.plants.find((plant) => plant.id === "ocotillo")?.idNotes).toBeNull();
  });

  it("reads --source and --approve, and the command leaves spots pending", () => {
    expect(parseImportArgs([], "/repo/catalog/plants.json")).toEqual({
      source: "/repo/catalog/plants.json",
      approve: [],
    });
    expect(
      parseImportArgs(
        ["--source", "/workspace/plants/plants.json", "--approve", "spot-a,spot-b"],
        "/repo/catalog/plants.json",
      ),
    ).toEqual({
      source: "/workspace/plants/plants.json",
      approve: ["spot-a", "spot-b"],
    });
    expect(parseImportArgs(["--approve", "spot-a", "spot-b", "--source=curator.json"], "default.json")).toEqual({
      source: "curator.json",
      approve: ["spot-a", "spot-b"],
    });

    const source = readFileSync("scripts/catalog/import-catalog.ts", "utf8");
    expect(source).toContain("parseImportArgs");
    expect(source).toContain('statusWhenMissing: "pending"');
    expect(source).not.toContain('statusWhenMissing: "approved"');
    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).toMatch(/--approve/);
    expect(readme).toMatch(/--source/);
    expect(readme).not.toMatch(/copies them in as \*\*approved\*\*/);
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
  });

  it("BE1-11 tells readers to use the installed Postgres version", () => {
    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).not.toMatch(/pg_ctlcluster 16/);
    expect(readme).toMatch(/postgresql-16/);
    expect(readme).toMatch(/installed version/i);
  });
});
