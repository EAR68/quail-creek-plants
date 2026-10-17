import { describe, expect, it } from "vitest";

import { labelScreenBox } from "@/components/labelBox";
import { LABEL_TEXT_SIZE, neighborLabelAnchor } from "@/components/mapPageScript";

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
});
