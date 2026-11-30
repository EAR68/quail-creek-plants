import { describe, expect, it } from "vitest";

import { wasHereLabelBox } from "@/data/fieldCheck";

type Box = { left: number; top: number; width: number; height: number };
const PIN = 24;

function hitsPin(box: Box, pin: { x: number; y: number }): boolean {
  const nearestX = Math.max(box.left, Math.min(pin.x, box.left + box.width));
  const nearestY = Math.max(box.top, Math.min(pin.y, box.top + box.height));
  return Math.hypot(pin.x - nearestX, pin.y - nearestY) < PIN;
}

describe("'Was here' label at large text (VC49 cosmetic)", () => {
  it("sits beside the old spot, not on top of it", () => {
    const origin = { x: -150, y: 0 };
    const box = wasHereLabelBox({ origin, pins: [], fontScale: 2 })!;
    expect(hitsPin(box, origin)).toBe(false);
  });

  it("moves to a side with no neighbouring pin (ui34: pins left and right of the old spot)", () => {
    const origin = { x: -150, y: 0 };
    const pins = [{ x: -200, y: -10 }, { x: -96, y: -14 }];
    const box = wasHereLabelBox({ origin, pins, fontScale: 2 })!;
    for (const pin of [origin, ...pins, { x: 0, y: 0 }]) expect(hitsPin(box, pin)).toBe(false);
  });

  it("when every side is taken, drops the label instead of covering a pin (never shortened since VC55)", () => {
    const origin = { x: -150, y: 0 };
    const pins = [-1, 0, 1].flatMap((i) => [
      { x: -150 + i * 40, y: -60 }, { x: -150 + i * 40, y: 60 }, { x: -260, y: i * 40 }, { x: -40, y: i * 40 },
    ]);
    expect(wasHereLabelBox({ origin, pins, fontScale: 2 })).toBeNull();
  });

  it("the move strip places the label with it, using the other pins on the map", async () => {
    const { readFileSync } = await import("node:fs");
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("wasHereLabelBox({");
    expect(mode).toContain("{wasHereLabel.text}");
    expect(mode).toContain("{WAS_HERE_KEY}");
  });
});
