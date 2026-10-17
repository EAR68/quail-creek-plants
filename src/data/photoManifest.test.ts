import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import catalog from "../../catalog/plants.json";

const root = path.resolve(__dirname, "../..");

describe("bundled plant photos", () => {
  it("resolves every catalog photo and references every bundled file", () => {
    const files = catalog.flatMap((plant) => plant.photos.map((photo) => photo.file));
    const manifest = readFileSync(path.join(root, "src/data/photoManifest.ts"), "utf8");
    const bundled = readdirSync(path.join(root, "assets/plants"))
      .filter((name) => name.endsWith(".jpg"))
      .sort();
    for (const file of files) {
      expect(manifest).toContain(`"${file}"`);
      expect(manifest).toContain(`require("../../assets/plants/${file}")`);
      expect(bundled).toContain(file);
    }
    expect(bundled).toEqual([...new Set(files)].sort());
    for (const plant of catalog) {
      expect(plant.photos[0]?.file).toMatch(/_1_/);
      for (const photo of plant.photos) {
        expect(photo.caption.trim().length).toBeGreaterThan(0);
      }
    }
    expect(manifest).not.toContain("placeholder");
  });
});
