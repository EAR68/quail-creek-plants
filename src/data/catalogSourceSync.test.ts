import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const sourcePath = path.join(root, "data/catalog-source/plants.json");
const bundledPath = path.join(root, "catalog/plants.json");
const sourcePhotos = path.join(root, "data/catalog-source/photos");
const bundledPhotos = path.join(root, "assets/plants");

const TRUE_SPOTS = [
  "beaked-yucca-1",
  "beaked-yucca-2",
  "beaked-yucca-3",
  "blue-grama-1",
  "bottlebrush-1",
  "buffelgrass-1",
  "chain-fruit-cholla-1",
  "chain-fruit-cholla-2",
  "date-palm-1",
  "desert-ironwood-1",
  "engelmann-prickly-pear-1",
  "engelmann-prickly-pear-2",
  "hopbush-1",
  "jojoba-1",
  "juniper-1",
  "lantana-1",
  "live-oak-1",
  "live-oak-2",
  "mediterranean-fan-palm-1",
  "mexican-bird-of-paradise-1",
  "mexican-fan-palm-1",
  "mulga-1",
  "olive-2",
  "palo-verde-1",
  "palo-verde-2",
  "parrys-agave-1",
  "pencil-cholla-1",
  "purple-leaf-plum-1",
  "red-yucca-3",
  "resin-spurge-1",
  "santa-rita-prickly-pear-1",
  "santa-rita-prickly-pear-2",
  "slipper-plant-1",
  "texas-ebony-1",
  "texas-sage-1",
  "texas-sage-2",
  "threadleaf-groundsel-1",
  "velvet-mesquite-1",
  "velvet-mesquite-2",
];

const PRIVATE_KEYS = ["private_note", "owner_ok_by", "owner_ok_at"];

type Photo = { file?: string; caption?: string };
type Location = { id?: string; species_unconfirmed?: boolean; status?: string };
type Plant = {
  id?: string;
  common_name?: string;
  caution?: string;
  daily_facts?: string[];
  photos?: Photo[];
  locations?: Location[];
};

describe("bundled catalog matches the curated source", () => {
  it("keeps plant ids, field values, and photo filenames in step with data/catalog-source", async () => {
    expect(existsSync(sourcePath)).toBe(true);
    const source = JSON.parse(readFileSync(sourcePath, "utf8")) as Plant[];
    const bundled = JSON.parse(readFileSync(bundledPath, "utf8")) as Plant[];

    expect(bundled.map((plant) => plant.id)).toEqual(source.map((plant) => plant.id));
    expect(bundled).toEqual(source);

    const photos = source.flatMap((plant) => plant.photos?.map((photo) => photo.file ?? "") ?? []);
    expect(photos).toHaveLength(210);
    expect(new Set(photos).size).toBe(photos.length);
    expect(source).toHaveLength(44);
    expect(source.reduce((count, plant) => count + (plant.daily_facts?.length ?? 0), 0)).toBe(102);

    const onDisk = (dir: string) =>
      readdirSync(dir)
        .filter((name) => name.endsWith(".jpg"))
        .sort();
    expect(onDisk(sourcePhotos)).toEqual([...photos].sort());
    expect(onDisk(bundledPhotos)).toEqual([...photos].sort());

    const yucca = source.find((plant) => plant.id === "red-yucca");
    const yuccaFiles = yucca?.photos?.map((photo) => photo.file) ?? [];
    expect(yuccaFiles).toHaveLength(15);
    expect(yuccaFiles).not.toContain("red-yucca_5_flowers.jpg");
    expect(yuccaFiles).not.toContain("red-yucca_6_flowers.jpg");

    const datura = source.find((plant) => plant.id === "sacred-datura");
    expect(datura?.common_name).toBe("Desert Thorn-apple");
    expect(datura?.caution).toMatch(/^DANGER:/);
    expect(datura?.photos?.[0]?.caption).toMatch(/^Desert Thorn-apple:/);

    const flags = source.flatMap((plant) => plant.locations ?? []);
    expect(flags).toHaveLength(65);
    expect(flags.every((spot) => typeof spot.species_unconfirmed === "boolean")).toBe(true);
    expect(flags.filter((spot) => spot.species_unconfirmed).map((spot) => spot.id).sort()).toEqual(TRUE_SPOTS);
    expect(flags.some((spot) => spot.status === "pending")).toBe(false);
    expect(privateKeys(source)).toEqual([]);

    for (const file of photos) {
      const asset = path.join(bundledPhotos, file);
      const info = statSync(asset);
      const meta = await sharp(asset).metadata();
      expect(info.size).toBeLessThan(900_000);
      expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1600);
      expect(meta.exif).toBeUndefined();
    }
  });

  it("reads locations[].species_unconfirmed so a re-import keeps the true spots", async () => {
    const modulePath = path.join(root, "scripts/catalog/importCatalog.ts");
    expect(existsSync(modulePath)).toBe(true);
    const importer = await import("../../scripts/catalog/importCatalog");
    const catalog = JSON.parse(readFileSync(bundledPath, "utf8")) as unknown[];
    const options = { statusWhenMissing: "approved" as const };

    const first = importer.planCatalogImport(catalog, options);
    const again = importer.planCatalogImport(catalog, options);
    const trueIds = (plan: { locations: { id: string; speciesUnconfirmed: boolean }[] }) =>
      plan.locations
        .filter((spot) => spot.speciesUnconfirmed)
        .map((spot) => spot.id)
        .sort();
    expect(trueIds(first)).toEqual(TRUE_SPOTS);
    expect(trueIds(again)).toEqual(TRUE_SPOTS);
    expect(first.locations.every((spot) => typeof spot.speciesUnconfirmed === "boolean")).toBe(true);

    const kept = importer.planCatalogImport(
      [
        {
          id: "lantana",
          common_name: "Lantana",
          species_unconfirmed: false,
          locations: [{ id: "lantana-1", lat: 31.1, lon: -110.1, species_unconfirmed: true }],
        },
      ],
      options,
    );
    expect(kept.locations[0]?.speciesUnconfirmed).toBe(true);

    const source = readFileSync(modulePath, "utf8");
    expect(source).toContain("species_unconfirmed = excluded.species_unconfirmed");
    expect(source).toContain("spot.speciesUnconfirmed");
  });
});

function privateKeys(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) privateKeys(item, found);
    return found;
  }
  if (!value || typeof value !== "object") return found;
  for (const [key, item] of Object.entries(value)) {
    if (PRIVATE_KEYS.includes(key)) found.push(key);
    privateKeys(item, found);
  }
  return found;
}
