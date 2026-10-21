import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  YARD_EXACT_SPOT_BODY,
  YARD_EXACT_SPOT_HEADING,
  YARD_EXACT_SPOT_PARAGRAPHS,
} from "../../src/data/yardExactSpotCopy";
import { parseImportArgs, planCatalogImport } from "./importCatalog";
import bundled from "../../catalog/plants.json";

/** The Curator's file is 11 plants and 13 spots, each with its own id. */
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
              id: "yard-1",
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
      publicNote: "By the patio",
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
          locations: [{ id: "draft-1", lat: 31.25, lon: -110.25 }],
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
            locations: [{ id: "bad-1", lat: 1, lon: 2, status: "draft" }],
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
      publicNote: "By the path",
      speciesUnconfirmed: true,
    });
    expect(plan.locations[1]).toMatchObject({
      id: "spot-b",
      publicNote: null,
      speciesUnconfirmed: true,
    });
    expect(plan.locations[2]).toMatchObject({
      id: "spot-c",
      publicNote: null,
      speciesUnconfirmed: false,
    });
    expect(plan.plants.find((plant) => plant.id === "ocotillo")?.idNotes).toBeNull();
  });

  it("BE1-21 writes a fixed id on every bundled spot and keeps its date", () => {
    const file = JSON.parse(readFileSync("catalog/plants.json", "utf8")) as Array<{
      id: string;
      locations: Array<Record<string, unknown>>;
    }>;
    const fileIds: string[] = [];
    for (const plant of file) {
      expect(plant.locations.length).toBeGreaterThan(0);
      for (const spot of plant.locations) {
        expect(spot.id).toBe(`${plant.id}-1`);
        expect(spot.date).toEqual(expect.any(String));
        expect(String(spot.date).length).toBeGreaterThan(0);
        fileIds.push(String(spot.id));
      }
    }
    expect(new Set(fileIds).size).toBe(fileIds.length);

    const plan = planCatalogImport(file, { statusWhenMissing: "pending" });
    const moved = planCatalogImport(
      file.map((plant) =>
        plant.id === "lantana"
          ? {
              ...plant,
              locations: [
                { id: "lantana-extra", lat: 31.1, lon: -110.1, date: "2026-10-16" },
                ...plant.locations,
              ],
            }
          : plant,
      ),
      { statusWhenMissing: "pending" },
    );
    const lantana = moved.locations.filter((spot) => spot.plantId === "lantana");
    expect(lantana.map((spot) => spot.id)).toEqual(["lantana-extra", "lantana-1"]);
    expect(lantana[1]).toMatchObject({ lat: 31.893794, recordedOn: "2026-10-10" });
    expect(plan.locations.map((spot) => spot.id).sort()).toEqual([...fileIds].sort());
  });

  it("BE1-28 rejects a spot id that is used more than once", () => {
    expect(() =>
      planCatalogImport(
        [
          {
            id: "lantana",
            common_name: "Lantana",
            locations: [
              { id: "lantana-1", lat: 31.2, lon: -110.2 },
              { id: "lantana-1", lat: 31.3, lon: -110.3 },
            ],
          },
        ],
        { statusWhenMissing: "pending" },
      ),
    ).toThrow(/lantana-1/);
  });

  it("BE1-21 rejects a spot with no id and names the plant and its position", () => {
    expect(() =>
      planCatalogImport(
        [
          {
            id: "lantana",
            common_name: "Lantana",
            locations: [
              { id: "lantana-1", lat: 31.2, lon: -110.2, date: "2026-10-10" },
              { lat: 31.1, lon: -110.1, date: "2026-10-11" },
            ],
          },
        ],
        { statusWhenMissing: "pending" },
      ),
    ).toThrow(/lantana[\s\S]*\b2\b|\b2\b[\s\S]*lantana/);
  });

  it("BE1-24 reads --clear-yard as the only way to clear a yard flag", () => {
    expect(parseImportArgs(["--clear-yard", "lantana-1"], "default.json")).toMatchObject({
      clearYard: ["lantana-1"],
    });
    expect(parseImportArgs(["--clear-yard=lantana-1,ocotillo-1"], "default.json")).toMatchObject({
      clearYard: ["lantana-1", "ocotillo-1"],
    });
  });

  it("BE1-14 keeps an explicit spot id and the catalog note", () => {
    const plan = planCatalogImport(
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            {
              id: "lantana-1",
              lat: 31.1,
              lon: -110.1,
              note: "Quail Creek, Sahuarita AZ; average of 3 photos",
            },
            { id: "kept-id", lat: 31.2, lon: -110.2 },
          ],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    const spots = plan.locations as Array<Record<string, unknown>>;

    expect(spots.map((spot) => spot.id)).toEqual(["lantana-1", "kept-id"]);
    expect(spots[0]?.publicNote).toBe("Quail Creek, Sahuarita AZ; average of 3 photos");
    expect(spots[0]?.privateNote ?? null).toBeNull();
  });

  it("BE1-14 approves every non-yard spot and leaves yard spots pending", () => {
    const options = { statusWhenMissing: "pending" as const, approveAllNonYard: true };
    const curator = planCatalogImport(curatorElevenPlants(), options);
    expect(curator.plants).toHaveLength(11);
    expect(curator.locations).toHaveLength(13);
    expect(curator.locations.every((spot) => spot.status === "approved")).toBe(true);
    expect((curator.locations as Array<Record<string, unknown>>).map((spot) => spot.id)).toEqual([
      "tecoma-orange-jubilee-1",
      "slipper-plant-1",
      "lantana-1",
      "lantana-2",
      "red-bird-of-paradise-1",
      "red-yucca-1",
      "ocotillo-1",
      "ocotillo-2",
      "sacred-datura-1",
      "brittlebush-1",
      "desert-willow-1",
      "fairy-duster-1",
      "prickly-pear-1",
    ]);

    const mixed = planCatalogImport(
      [
        {
          id: "lantana",
          common_name: "Lantana",
          locations: [
            { id: "lantana-1", lat: 31.1, lon: -110.1 },
            { id: "lantana-2", lat: 31.2, lon: -110.2, private_yard: true },
          ],
        },
      ],
      options,
    );
    expect(mixed.locations.map((spot) => spot.status)).toEqual(["approved", "pending"]);
    expect(mixed.locations[1]?.privateYard).toBe(true);
  });

  it("BE1-15 keeps species_unconfirmed as a boolean and leaves the spot note unchanged", () => {
    const plan = planCatalogImport(
      [
        {
          id: "ocotillo",
          common_name: "Ocotillo",
          species_unconfirmed: true,
          locations: [
            { id: "ocotillo-1", lat: 31.1, lon: -110.1, note: "By the path" },
            { id: "ocotillo-2", lat: 31.2, lon: -110.2, species_unconfirmed: false, note: "Second spot" },
          ],
        },
      ],
      { statusWhenMissing: "pending" },
    );
    const spots = plan.locations as Array<Record<string, unknown>>;
    expect(spots[0]).toMatchObject({
      speciesUnconfirmed: true,
      publicNote: "By the path",
    });
    expect(spots[1]).toMatchObject({
      speciesUnconfirmed: false,
      publicNote: "Second spot",
    });
    expect(JSON.stringify(spots)).not.toContain("Species unconfirmed.");
  });

  it("reads --source and --approve, and the command leaves spots pending", () => {
    expect(parseImportArgs([], "/repo/catalog/plants.json")).toEqual({
      source: "/repo/catalog/plants.json",
      approve: [],
      approveAllNonYard: false,
      clearYard: [],
    });
    expect(
      parseImportArgs(
        ["--source", "/workspace/plants/plants.json", "--approve", "spot-a,spot-b"],
        "/repo/catalog/plants.json",
      ),
    ).toEqual({
      source: "/workspace/plants/plants.json",
      approve: ["spot-a", "spot-b"],
      approveAllNonYard: false,
      clearYard: [],
    });
    expect(parseImportArgs(["--approve", "spot-a", "spot-b", "--source=curator.json"], "default.json")).toEqual({
      source: "curator.json",
      approve: ["spot-a", "spot-b"],
      approveAllNonYard: false,
      clearYard: [],
    });
    expect(parseImportArgs(["--approve-all-non-yard", "--source=curator.json"], "default.json")).toEqual({
      source: "curator.json",
      approve: [],
      approveAllNonYard: true,
      clearYard: [],
    });

    const source = readFileSync("scripts/catalog/import-catalog.mts", "utf8");
    expect(source).toContain("parseImportArgs");
    expect(source).toContain('statusWhenMissing: "pending"');
    expect(source).not.toContain('statusWhenMissing: "approved"');
    expect(source).toContain("approveAllNonYard");
    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).toMatch(/--approve/);
    expect(readme).toMatch(/--approve-all-non-yard/);
    expect(readme).toMatch(/--source/);
    expect(readme).toMatch(/public_note/);
    expect(readme).toMatch(/private_note/);
    expect(readme).toMatch(/species_unconfirmed/);
    expect(readme).toMatch(/yard_spots_publishable/);
    expect(readme).not.toMatch(/there is no column/i);
    expect(readme).not.toMatch(/copies them in as \*\*approved\*\*/);
  });

  it("BE1-16 prints Eric's yard warning from the shared copy when a yard spot is imported", () => {
    const importer = readFileSync("scripts/catalog/importCatalog.ts", "utf8");
    expect(importer).toContain("YARD_EXACT_SPOT_HEADING");
    expect(importer).toContain("YARD_EXACT_SPOT_BODY");
    const sql = readFileSync("supabase/migrations/20261021140000_catalog_phase1.sql", "utf8");
    expect(sql).toContain(YARD_EXACT_SPOT_HEADING);
    expect(sql).toContain(YARD_EXACT_SPOT_BODY);
    for (const paragraph of YARD_EXACT_SPOT_PARAGRAPHS) {
      expect(sql).toContain(paragraph);
    }
    expect(sql).toMatch(/comment on column plant_locations\.private_yard/i);
    expect(sql).toMatch(/comment on column plant_locations\.owner_ok_at/i);
    expect(sql).toMatch(/yard_spots_publishable/);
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
  it("BE1-26 runs import-photos and the catalog scripts without a top-level await crash", () => {
    const manifestPath = path.resolve("src/data/photoManifest.ts");
    const before = readFileSync(manifestPath, "utf8");
    try {
      const photos = spawnSync("npm", ["run", "import-photos"], {
        cwd: path.resolve(process.cwd()),
        encoding: "utf8",
      });
      const photoOutput = `${photos.stdout}\n${photos.stderr}`;
      expect(photos.status, photoOutput).toBe(0);
      expect(photoOutput).not.toMatch(/top-level await/i);
      expect(photos.stdout).toMatch(/Wrote \d+ photo requires/);

      for (const name of ["import-catalog", "publish-catalog"]) {
        const result = spawnSync("npm", ["run", name], {
          cwd: path.resolve(process.cwd()),
          encoding: "utf8",
          env: { ...process.env, DATABASE_URL: "" },
        });
        const output = `${result.stdout}\n${result.stderr}`;
        expect(output, name).not.toMatch(/top-level await/i);
        expect(output, name).toMatch(/no database/i);
      }
    } finally {
      writeFileSync(manifestPath, before);
    }
  });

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
    const source = readFileSync("scripts/catalog/publish-catalog.mts", "utf8");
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
