import { describe, expect, it } from "vitest";

import {
  bestPlantPhoto,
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
});
