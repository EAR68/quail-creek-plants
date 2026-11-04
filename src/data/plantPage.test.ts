import { describe, expect, it } from "vitest";

import { bestPlantPhoto, photosBySpotLine, plantHeaderChrome, spotPlaceHeading, spotPreviewTiles } from "@/data/plantPage";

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
