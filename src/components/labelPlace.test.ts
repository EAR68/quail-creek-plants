import { describe, expect, it } from "vitest";

import { labelAnchors, placeLabel, type LabelBounds } from "@/components/labelPlace";

const RED_BIRD = "Red Bird of Paradise (Pride of Barbados)";

function bounds(width: number, height: number, textSize: number): LabelBounds {
  return { width, height, textSize, cardTop: 0, rects: [] };
}

describe("browse label placement", () => {
  it("draws Red Bird at 360x780 and 1.5x when the right side has room", () => {
    const placed = placeLabel(RED_BIRD, 77, 289, "red-bird-of-paradise", [], bounds(360, 780, 24), [], null);
    expect(placed).not.toBeNull();
    expect(placed?.anchor).toBe("left");
    expect(placed!.box.left).toBeGreaterThanOrEqual(4);
    expect(placed!.box.right).toBeLessThanOrEqual(356);
    expect(placed!.box.right - placed!.box.left).toBeLessThanOrEqual(249);
    expect(placed!.box.bottom).toBeLessThanOrEqual(776);
  });

  it("uses the interior side for a half-off pin and for a pin just inside that edge", () => {
    expect(labelAnchors(2, 390)).toEqual(labelAnchors(20, 390));
    expect(labelAnchors(2, 390)[0]).toBe("left");
    expect(labelAnchors(388, 390)).toEqual(labelAnchors(370, 390));
    expect(labelAnchors(388, 390)[0]).toBe("right");

    const halfOff = placeLabel("Ocotillo", 2, 400, "ocotillo", [], bounds(390, 844, 16), [], null);
    const inside = placeLabel("Ocotillo", 40, 400, "ocotillo", [], bounds(390, 844, 16), [], null);
    expect(halfOff).not.toBeNull();
    expect(inside).not.toBeNull();
    expect(halfOff?.anchor).toBe(inside?.anchor);
    expect(halfOff!.box.left).toBeGreaterThanOrEqual(4);
    expect(halfOff!.box.right).toBeLessThanOrEqual(386);

    const offLeft = placeLabel("Ocotillo", -8, 400, "ocotillo", [], bounds(390, 844, 16), [], null);
    const offRight = placeLabel("Ocotillo", 398, 400, "ocotillo", [], bounds(390, 844, 16), [], null);
    expect(offLeft?.anchor).toBe("left");
    expect(offRight?.anchor).toBe("right");
    expect(offLeft!.box.left).toBeGreaterThanOrEqual(4);
    expect(offRight!.box.right).toBeLessThanOrEqual(386);
  });

  it("still hides a name that cannot fit on the interior side", () => {
    const tight = bounds(80, 400, 16);
    expect(placeLabel("Ocotillo", 2, 200, "ocotillo", [], tight, [], null)).toBeNull();
    expect(placeLabel("Ocotillo", 30, 200, "ocotillo", [], tight, [], null)).toBeNull();
  });
});
