import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import { LOCATION_COLUMNS, PHOTO_COLUMNS, PHOTO_SPOT_COLUMNS, PLANT_COLUMNS } from "@/services/remoteCatalog";

describe("community groundwork staging check", () => {
  it("uses vc45's exact selects and does not write", async () => {
    const scriptPath = path.join(process.cwd(), "scripts/staging/community-groundwork-verify.mjs");
    const source = readFileSync(scriptPath, "utf8");
    expect(source).not.toMatch(/\b(insert|update|delete|rpc)\b/i);
    const mod = await import(pathToFileURL(scriptPath).href);
    const requests = mod.vc45Requests("https://example.test") as [string, string][];
    const byName = Object.fromEntries(requests.map(([name, url]) => [name, new URL(url)]));
    expect(byName.plants.searchParams.get("select")).toBe(PLANT_COLUMNS.join(","));
    expect(byName.photos.searchParams.get("select")).toBe(PHOTO_COLUMNS.join(","));
    expect(byName.photos.searchParams.get("order")).toBe("sort_order.asc");
    expect(byName.plant_locations.searchParams.get("select")).toBe(LOCATION_COLUMNS.join(","));
    expect(byName.plant_locations.searchParams.get("status")).toBe("eq.approved");
    expect(byName.photo_spots.searchParams.get("select")).toBe(PHOTO_SPOT_COLUMNS.join(","));
    expect(byName.catalog_settings.searchParams.get("select")).toBe("catalog_revision");
    expect(byName.catalog_settings.searchParams.get("id")).toBeNull();
    expect(byName.catalog_settings.searchParams.get("order")).toBeNull();
    expect(byName.catalog_settings.search).not.toContain("id=");

    const pre = mod.preM2Requests("https://example.test") as [string, string][];
    const preNames = pre.map(([name]) => name);
    expect(preNames).toEqual(["plants", "photos", "plant_locations", "photo_spots"]);
    const same = { status: 200, body: "[]" };
    const unchanged = mod.compareCaptures(
      { plants: same, photos: same, plant_locations: same, photo_spots: same },
      {
        plants: same,
        photos: same,
        plant_locations: same,
        photo_spots: same,
        catalog_settings: { status: 200, body: "[{\"catalog_revision\":1}]" },
      },
    );
    expect(unchanged.changes).toEqual([]);
    expect(unchanged.knownAdditions).toEqual(["catalog_settings"]);
    const drifted = mod.compareCaptures(
      { plants: same },
      { plants: { status: 200, body: "[{\"id\":\"ocotillo\"}]" } },
    );
    expect(drifted.changes).toEqual(["plants"]);
  });
});
