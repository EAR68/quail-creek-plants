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
    expect(files).toHaveLength(204);
    expect(bundled).toHaveLength(204);
    expect(bundled).toEqual([...new Set(files)].sort());
    const yucca = catalog.find((plant) => plant.id === "red-yucca");
    expect(yucca?.photos.map((photo) => photo.file)).toEqual([
      "red-yucca_1_habit.jpg",
      "red-yucca_2_rosette.jpg",
      "red-yucca_3_seedpods.jpg",
      "red-yucca_4_flowers.jpg",
      "red-yucca_7_flower-stalk.jpg",
      "red-yucca_8_habit.jpg",
      "red-yucca_9_seedpods.jpg",
      "red-yucca_10_leaves.jpg",
      "red-yucca_11_seed-stalk.jpg",
      "red-yucca_12_seeds.jpg",
      "red-yucca_11_planting.jpg",
      "red-yucca_12_leaves.jpg",
      "red-yucca_13_planting-2.jpg",
      "red-yucca_14_flowers.jpg",
      "red-yucca_15_buds.jpg",
    ]);
    expect(yucca?.photos.map((photo) => photo.file)).not.toContain("red-yucca_5_flowers.jpg");
    expect(yucca?.photos.map((photo) => photo.file)).not.toContain("red-yucca_6_flowers.jpg");
    for (const plant of catalog) {
      for (const photo of plant.photos) {
        expect(photo.caption.trim().length).toBeGreaterThan(0);
      }
    }
    expect(manifest).not.toContain("placeholder");
  });
});
