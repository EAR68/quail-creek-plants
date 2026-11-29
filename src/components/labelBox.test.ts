import { describe, expect, it } from "vitest";

import { labelScreenBox } from "@/components/labelBox";
import { LABEL_TEXT_SIZE, focusedPinPlacement, neighborLabelAnchor, selectedChipAnchor } from "@/components/mapPageScript";

describe("map label box", () => {
  it("hangs a top-anchored label below the pin", () => {
    const box = labelScreenBox("top", { x: 100, y: 200 }, { width: 80, height: 20 }, LABEL_TEXT_SIZE);
    const scale = LABEL_TEXT_SIZE / 24;
    const drop = (1.35 * 24 - 7) * scale;
    expect(box.top).toBeCloseTo(200 + drop);
    expect(box.bottom).toBeCloseTo(box.top + 20);
    expect(box.left).toBeCloseTo(60);
    expect(box.right).toBeCloseTo(140);
    expect(box.bottom).toBeGreaterThan(200);
  });

  it("hangs a neighbor label inward so it stays inside the right edge", () => {
    const width = 390;
    const labelWidth = 160;
    expect(neighborLabelAnchor(370, width, labelWidth, 24)).toBe("right");
    const hung = labelScreenBox("right", { x: 370, y: 200 }, { width: labelWidth, height: 40 }, LABEL_TEXT_SIZE);
    expect(hung.right).toBeLessThanOrEqual(width);
    expect(hung.left).toBeGreaterThanOrEqual(0);
    const centered = labelScreenBox("top", { x: 370, y: 200 }, { width: labelWidth, height: 40 }, LABEL_TEXT_SIZE);
    expect(centered.right).toBeGreaterThan(width);
    expect(neighborLabelAnchor(200, width, labelWidth, 24)).toBe("top");
  });

  it("moves the focused chip to the right when the left side covers the controls", () => {
    const anchor = selectedChipAnchor(230, 340, 120, 60, 390, 600, 320, 190, 500, 24);
    expect(anchor).toBe("left");
  });

  it("drops a long chip below the pin when neither side fits", () => {
    const place = focusedPinPlacement(241, 402, 276, 114, 32, 360, 780, 300, 210, 504, 24);
    expect(place).toBeTruthy();
    if (!place) return;
    const box = labelScreenBox(place.anchor, place, { width: 276, height: 114 }, 32);
    expect(place.y).toBeGreaterThanOrEqual(300 + 24);
    expect(place.y).toBeLessThanOrEqual(504 - 24);
    expect(box.left).toBeGreaterThanOrEqual(24);
    expect(box.right).toBeLessThanOrEqual(360 - 24);
    expect(box.bottom).toBeLessThanOrEqual(504 - 24);
    expect(box.top).toBeGreaterThanOrEqual(300 + 24);
  });

  it("leaves a short chip beside the pin when that side is clear", () => {
    const place = focusedPinPlacement(200, 400, 80, 40, 16, 390, 800, 180, 120, 600, 24);
    expect(place).toEqual({ x: 200, y: 400, anchor: "left" });
  });

  it("flips the chip off a neighbor pin", () => {
    const blocked = focusedPinPlacement(200, 400, 80, 40, 16, 390, 800, 180, 120, 600, 24, null, [
      { dx: 70, dy: 0, r: 24 },
    ]);
    expect(blocked).toBeTruthy();
    expect(blocked?.anchor).not.toBe("left");
    if (!blocked) return;
    const box = labelScreenBox(blocked.anchor, blocked, { width: 80, height: 40 }, 16);
    const nx = blocked.x + 70;
    const ny = blocked.y;
    const covered = nx >= box.left - 24 && nx <= box.right + 24 && ny >= box.top - 24 && ny <= box.bottom + 24;
    expect(covered).toBe(false);
  });
});
