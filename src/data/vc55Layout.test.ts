import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MOVE_FOOTER_LINE, MOVE_FOOTER_STACKED, movedLabel, movePanelHeight, movePinnedHeight, moveStripMinHeight, WAS_HERE_KEY, wasHereLabelBox } from "@/data/fieldCheck";

// QA's emulator: 1080x1920 at 420 dpi = 411x731 dp, status bar 24, Field check bar ~64.
const QA = { screenHeight: 731, topChrome: 24 + 64 };
type Box = { left: number; top: number; width: number; height: number };
const hitsPin = (box: Box, pin: { x: number; y: number }) => {
  const nx = Math.max(box.left, Math.min(pin.x, box.left + box.width));
  const ny = Math.max(box.top, Math.min(pin.y, box.top + box.height));
  return Math.hypot(pin.x - nx, pin.y - ny) < 24;
};
const inside = (box: Box, bounds: Box) =>
  box.left >= bounds.left && box.top >= bounds.top && box.left + box.width <= bounds.left + bounds.width && box.top + box.height <= bounds.top + bounds.height;

describe("VC55 item 1: 'Was here' is never truncated", () => {
  const origin = { x: 0, y: 30 };
  const big = { left: -200, top: -150, width: 400, height: 300 };

  it("always says the whole 'Was here' when it shows, at 1x, 1.3x, 1.5x and 2x", () => {
    for (const fontScale of [1, 1.2999999523, 1.5, 2]) {
      const box = wasHereLabelBox({ origin, pins: [], fontScale, bounds: big });
      expect(box?.text).toBe("Was here");
    }
  });

  it("tries the clear sides in order: below, above, left, right", () => {
    const below = wasHereLabelBox({ origin, pins: [], fontScale: 1, bounds: big })!;
    expect(below.top).toBeGreaterThan(origin.y);
    expect(below.left + below.width / 2).toBeCloseTo(origin.x, 0);

    const far = { x: 0, y: 80 };
    const above = wasHereLabelBox({ origin: far, pins: [{ x: 0, y: 140 }], fontScale: 1, bounds: big })!;
    expect(above.top + above.height).toBeLessThan(far.y);

    // The moving pin sits at the strip centre (0, 0), right above the old spot: above is taken too.
    const left = wasHereLabelBox({ origin: { x: 0, y: 60 }, pins: [{ x: 0, y: 120 }], fontScale: 1, bounds: big })!;
    expect(left.left + left.width).toBeLessThan(0);

    const right = wasHereLabelBox({ origin: { x: 0, y: 60 }, pins: [{ x: 0, y: 120 }, { x: -70, y: 60 }], fontScale: 1, bounds: big })!;
    expect(right.left).toBeGreaterThan(0);
  });

  it("only takes a side that fits inside the strip, off every pin and the zoom column", () => {
    const bounds = { left: -205.5, top: -88, width: 411, height: 176 };
    const zoom = { left: 139.5, top: -23, width: 50, height: 98 };
    const pins = [{ x: -91, y: 19 }, { x: -66, y: 19 }, { x: -63, y: 1 }, { x: 103, y: -17 }];
    const box = wasHereLabelBox({ origin: { x: 0, y: 19 }, pins, fontScale: 2, avoid: [zoom], bounds })!;
    expect(box.text).toBe("Was here");
    expect(inside(box, bounds)).toBe(true);
    for (const pin of [{ x: 0, y: 19 }, { x: 0, y: 0 }, ...pins]) expect(hitsPin(box, pin)).toBe(false);
  });

  it("when no side fits inside the strip, drops the label (null) instead of shortening it", () => {
    const bounds = { left: -200, top: -30, width: 400, height: 60 };
    expect(wasHereLabelBox({ origin: { x: 0, y: 25 }, pins: [], fontScale: 2, bounds })).toBeNull();
    const crowded = [-1, 0, 1].flatMap((i) => [
      { x: i * 40, y: 90 }, { x: i * 40, y: -30 }, { x: -110, y: 30 + i * 30 }, { x: 110, y: 30 + i * 30 },
    ]);
    expect(wasHereLabelBox({ origin: { x: 0, y: 30 }, pins: crowded, fontScale: 1, bounds: big })).toBeNull();
  });

  it("the panel says '○ Red ring = where it was.' under the title when the label is dropped", () => {
    expect(WAS_HERE_KEY).toBe("○ Red ring = where it was.");
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("{WAS_HERE_KEY}");
    expect(mode).not.toContain('"Was"');
  });
});

describe("VC55 item 2: from 1.5x the move strip keeps 35% of the screen online too", () => {
  it("never drops under 35% at 1.5x and 2x, online and offline, with and without a gesture bar", () => {
    for (const fontScale of [1.5, 1.4999999, 2]) {
      for (const offline of [false, true]) {
        for (const safeBottom of [0, 24]) {
          expect(moveStripMinHeight({ ...QA, fontScale, offline, safeBottom })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.35));
        }
      }
    }
  });

  it("below 1.5x online keeps the 30% floor (unchanged)", () => {
    expect(moveStripMinHeight({ ...QA, fontScale: 1 })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.3));
    expect(moveStripMinHeight({ ...QA, fontScale: 1.2999999523 })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.3));
  });
});

describe("VC55 item 3: the footer from 1.5x is stacked, and 'N m' never splits", () => {
  it("joins the number and 'm' with a non-breaking space", () => {
    expect(movedLabel(5)).toBe("Moved\u00a05\u00a0m");
    expect(movedLabel(120)).toBe("Moved\u00a0120\u00a0m");
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("{moveStatusLabel(moved, !online)}");
  });

  it("counts a stacked footer (Moved line + 48dp cue button) from 1.5x, one 48dp line below", () => {
    expect(MOVE_FOOTER_LINE).toBe(48);
    expect(MOVE_FOOTER_STACKED).toBe(48 + 48);
    expect(movePinnedHeight(1)).toBe(MOVE_FOOTER_LINE + 8 + 56 + 16);
    expect(movePinnedHeight(1.2999999523)).toBe(MOVE_FOOTER_LINE + 8 + 56 + 16);
    expect(movePinnedHeight(1.5)).toBe(MOVE_FOOTER_STACKED + 8 + 56 + 16);
    expect(movePinnedHeight(2, 24)).toBe(MOVE_FOOTER_STACKED + 8 + 56 + 16 + 24);
    expect(movePanelHeight(1)).toBe(386);
    expect(movePanelHeight(1.2999999523)).toBe(476);
    expect(movePanelHeight(2)).toBe(448 + 48);
  });

  it("keeps Cancel, Save and the cue reachable at 1.3x, 1.5x and 2x: the pinned part fits under the strip with room left to scroll", () => {
    for (const fontScale of [1.2999999523, 1.5, 2]) {
      for (const offline of [false, true]) {
        for (const safeBottom of [0, 24]) {
          const strip = moveStripMinHeight({ ...QA, fontScale, offline, safeBottom });
          const room = QA.screenHeight - QA.topChrome - strip;
          // The title line at least stays visible in the scroll area above the pinned footer.
          expect(movePinnedHeight(fontScale, safeBottom) + Math.ceil(24 * 1.5) + 16).toBeLessThanOrEqual(room);
        }
      }
    }
  });
});
