import { describe, expect, it } from "vitest";

import { bundledCatalog } from "@/services/catalogSource";
import { mapSpotOrder } from "@/data/spotGroups";
import {
  bestPlantPhoto,
  orderedPlantPhotos,
  NAME_FONT_SCALE_CAP,
  photosBySpotLine,
  plantHeaderChrome,
  plantSpotPhotoGroups,
  scaledNameSize,
  SPOT_PIN_MIN_DP,
  spotPinDiameter,
  spotPlaceHeading,
  spotPreviewTiles,
} from "@/data/plantPage";

function moreCount(label: string | null): number {
  if (!label) return 0;
  const match = /^\+ (\d+) more$/.exec(label);
  if (!match) throw new Error(`unexpected more label ${label}`);
  return Number(match[1]);
}

function countLinePhotos(label: string): number {
  const match = /(\d+) photos?$/.exec(label);
  if (!match) throw new Error(`unexpected count line ${label}`);
  return Number(match[1]);
}

describe("plant page layout", () => {
  it("shrinks the sticky header only after the page scrolls", () => {
    expect(plantHeaderChrome(false)).toEqual({ backMinHeight: 56, nameScale: 1, shadow: false });
    expect(plantHeaderChrome(true)).toEqual({ backMinHeight: 56, nameScale: 0.92, shadow: true });
  });

  it("counts spots and photos with singulars and an unbreakable line", () => {
    expect(photosBySpotLine(4, 12)).toEqual({
      text: "4\u00A0spots · 12\u00A0photos",
      accessibilityLabel: "4 spots, 12 photos",
    });
    expect(photosBySpotLine(1, 1)).toEqual({
      text: "1\u00A0spot · 1\u00A0photo",
      accessibilityLabel: "1 spot, 1 photo",
    });
  });

  it("names a spot with its place and leaves the hero out of the two thumbs", () => {
    expect(spotPlaceHeading({ number: 2, place: "Via Del Oro" })).toBe("Spot 2 · Via Del Oro");
    expect(spotPlaceHeading({ number: 3, place: "" })).toBe("Spot 3");
    expect(spotPlaceHeading({ number: 3, place: "Spot 3" })).toBe("Spot 3");
    const photos = [
      { file: "hero.jpg", sortOrder: 1 },
      { file: "b.jpg", sortOrder: 2 },
      { file: "c.jpg", sortOrder: 3 },
      { file: "d.jpg", sortOrder: 4 },
    ];
    expect(bestPlantPhoto(photos)?.file).toBe("hero.jpg");
    expect(orderedPlantPhotos([
      { file: "z.jpg" },
      { file: "a.jpg" },
    ]).map((photo) => photo.file)).toEqual(["z.jpg", "a.jpg"]);
    expect(spotPinDiameter(1)).toBe(SPOT_PIN_MIN_DP);
    expect(spotPinDiameter(2)).toBe(64);
    expect(spotPinDiameter(0.5)).toBe(SPOT_PIN_MIN_DP);
    expect(NAME_FONT_SCALE_CAP).toBeGreaterThanOrEqual(2);
    expect(scaledNameSize(22, 1, 2)).toBe(44);
    expect(scaledNameSize(22, 0.92, 2)).toBeCloseTo(22 * 0.92 * 2);
    const spots = [
      { id: "a", number: 1, place: "Via Del Oro" },
      { id: "b", number: 2, place: "Patio" },
      { id: "c", number: 3, place: "" },
    ];
    const grouped = plantSpotPhotoGroups(spots, [
      { file: "hero.jpg", locationId: "c", sortOrder: 1 },
      { file: "a1.jpg", locationId: "a", sortOrder: 2 },
      { file: "b1.jpg", locationId: "b", sortOrder: 3 },
    ]);
    expect(grouped.line.accessibilityLabel.startsWith(`${grouped.groups.length} spots`)).toBe(true);
    expect(grouped.groups.map((group) => group.number)).toEqual([1, 2, 3]);
    expect(grouped.groups[2]?.seePhoto?.file).toBe("hero.jpg");
    expect(grouped.groups[2]?.thumbs).toEqual([]);
    expect(spotPreviewTiles(photos, "hero.jpg")).toEqual({
      thumbs: [
        { file: "b.jpg", sortOrder: 2 },
        { file: "c.jpg", sortOrder: 3 },
      ],
      more: 1,
      moreLabel: "+ 1 more",
    });
  });

  it("keeps the bundled hero and photo order the same as the live list", () => {
    const plants = bundledCatalog.listPlants();
    const bottlebrush = plants.find((plant) => plant.id === "bottlebrush");
    const datura = plants.find((plant) => plant.id === "sacred-datura");
    expect(bestPlantPhoto(bottlebrush?.photos ?? [])?.file).toBe("bottlebrush_3_whole-plant.jpg");
    expect(bestPlantPhoto(datura?.photos ?? [])?.file).toBe("sacred-datura_2_flower.jpg");
    for (const plant of plants) {
      const listed = plant.photos.map((photo) => photo.file);
      const bundled = orderedPlantPhotos(plant.photos).map((photo) => photo.file);
      const live = plant.photos
        .map((photo, index) => ({ file: photo.file, sort: photo.sortOrder ?? index }))
        .sort((a, b) => a.sort - b.sort || a.file.localeCompare(b.file))
        .map((photo) => photo.file);
      expect(bundled, plant.id).toEqual(live);
      expect(bestPlantPhoto(plant.photos)?.file, plant.id).toBe(live[0]);
      expect(bundled, plant.id).toEqual(listed);
    }
  });

  it("reaches every photo named on the count line, for every bundled plant", () => {
    const plants = bundledCatalog.listPlants();
    expect(plants.length).toBeGreaterThan(0);
    for (const plant of plants) {
      const spots = mapSpotOrder(plant.locations, { permissionGranted: false, device: null });
      const spotIds = new Set(spots.map((spot) => spot.id));
      const model = plantSpotPhotoGroups(spots, plant.photos);
      const hero = bestPlantPhoto(plant.photos);
      const seen = new Set<string>();
      if (hero) seen.add(hero.file);
      let thumbs = 0;
      let more = 0;
      for (const group of model.groups) {
        for (const photo of group.thumbs) {
          expect(seen.has(photo.file), `${plant.id} shows ${photo.file} twice`).toBe(false);
          seen.add(photo.file);
          thumbs += 1;
        }
        const hidden = group.photos.filter((photo) => !group.thumbs.some((thumb) => thumb.file === photo.file));
        const n = moreCount(group.moreLabel);
        expect(hidden, `${plant.id} ${group.heading}`).toHaveLength(n);
        for (const photo of hidden) {
          expect(seen.has(photo.file), `${plant.id} hides ${photo.file} that is already shown`).toBe(false);
          seen.add(photo.file);
        }
        more += n;
        if (group.seePhoto) {
          expect(group.seePhoto.file).toBe(hero?.file);
          expect(group.thumbs.some((photo) => photo.file === group.seePhoto?.file)).toBe(false);
        }
      }
      const counted = countLinePhotos(model.line.accessibilityLabel);
      expect(counted, plant.id).toBe(plant.photos.length);
      expect((hero ? 1 : 0) + thumbs + more, plant.id).toBe(counted);
      for (const photo of plant.photos) {
        const noSpot = !photo.locationId || !spotIds.has(photo.locationId);
        expect(seen.has(photo.file), `${plant.id} leaves ${photo.file}${noSpot ? " (no spot)" : ""} out`).toBe(true);
      }
      expect(seen.size, plant.id).toBe(counted);
    }
  });
});
