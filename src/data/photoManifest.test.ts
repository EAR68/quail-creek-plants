import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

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
    expect(files).toHaveLength(22);
    expect(bundled).toHaveLength(22);
    expect(bundled).toEqual([...new Set(files)].sort());
    const yucca = catalog.find((plant) => plant.id === "red-yucca");
    expect(yucca?.photos.map((photo) => photo.file)).toEqual([
      "red-yucca_1_habit.jpg",
      "red-yucca_2_rosette.jpg",
      "red-yucca_3_seedpods.jpg",
      "red-yucca_4_flowers.jpg",
      "red-yucca_7_flower-stalk.jpg",
    ]);
    for (const plant of catalog) {
      for (const photo of plant.photos) {
        expect(photo.caption.trim().length).toBeGreaterThan(0);
      }
    }
    expect(manifest).not.toContain("placeholder");
  });

  it("BE1-23 keeps GPS and EXIF out of the bundled plant photos", async () => {
    const bundled = readdirSync(path.join(root, "assets/plants")).filter((name) => name.endsWith(".jpg"));
    expect(bundled.length).toBeGreaterThan(0);
    for (const name of bundled) {
      const bytes = readFileSync(path.join(root, "assets/plants", name));
      const meta = await sharp(bytes).metadata();
      expect(meta.exif, name).toBeUndefined();
      expect(meta.xmp, name).toBeUndefined();
      expect(meta.iptc, name).toBeUndefined();
      expect(bytes.includes(Buffer.from("Exif\0\0")), name).toBe(false);
    }
  });

  it("BE1-23 strips metadata when the bundled photos are prepared", () => {
    const scriptPath = [
      "scripts/import-photos.mts",
      "scripts/import-photos.ts",
      "scripts/import-photos.mjs",
    ]
      .map((name) => path.join(root, name))
      .find((name) => existsSync(name));
    const script = readFileSync(scriptPath ?? "", "utf8");
    expect(script).toContain("stripPhotoMetadata(");
  });
});
