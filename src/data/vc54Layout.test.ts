import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import {
  WAS_HERE_GHOST_OPACITY,
  cueScrollTarget,
  fieldChromeTop,
  fieldControlsTop,
  fieldPinOpacity,
  wasHereLabelBox,
  movePanelHeight,
  moveStripMinHeight,
} from "@/data/fieldCheck";

// QA's emulator: 411x731 dp, status bar 24, Field check bar ~64.
const QA = { screenHeight: 731, topChrome: 24 + 64 };

describe("VC54 (a): the pin being moved is a 40% ghost", () => {
  it("dims only the moving spot", () => {
    expect(WAS_HERE_GHOST_OPACITY).toBe(0.4);
    const moving = { plantId: "ocotillo", number: 2 };
    expect(fieldPinOpacity({ id: "ocotillo", number: 2 }, moving)).toBe(0.4);
    expect(fieldPinOpacity({ id: "ocotillo", number: 1 }, moving)).toBe(1);
    expect(fieldPinOpacity({ id: "agave", number: 2 }, moving)).toBe(1);
    expect(fieldPinOpacity({ id: "ocotillo", number: 2 }, null)).toBe(1);
  });

  it("the map screen draws its pins with that opacity and hears which spot is moving", () => {
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("opacity: fieldPinOpacity({ id: plant.id, number: index + 1 }, fieldMovingSpot)");
    expect(screen).toContain("onMovingSpot={setFieldMovingSpot}");
  });
});

describe("VC54 (b): offline in move mode the map strip keeps 35% of the screen", () => {
  it("never drops under 35% offline, at 1x, 1.3x and 2x", () => {
    for (const fontScale of [1, 1.2999999523, 1.5, 2]) {
      expect(moveStripMinHeight({ ...QA, fontScale, offline: true })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.35));
      expect(moveStripMinHeight({ ...QA, fontScale, offline: true, safeBottom: 24 })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.35));
    }
  });

  it("online keeps the vc53 floors", () => {
    expect(moveStripMinHeight({ ...QA, fontScale: 1 })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.3));
    expect(QA.topChrome + moveStripMinHeight({ ...QA, fontScale: 2 })).toBeGreaterThanOrEqual(Math.ceil(731 * 0.35));
  });
});

describe("VC54 (c): 'Moved' sits in the pinned footer", () => {
  it("the panel height counts a 48dp footer line and no 'Moved' line in the step block", () => {
    // Footer: a 48dp line (Moved + cue) and 8dp above Cancel/Save. Step block: the chips alone (56).
    expect(movePanelHeight(1)).toBe(386);
    expect(movePanelHeight(1.2999999523)).toBe(476);
    expect(movePanelHeight(2)).toBe(448);
    expect(movePanelHeight(2, 24)).toBe(448 + 24);
    const source = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(source).toContain('testID="move-footer"');
  });
});

describe("VC54 (d): the cue scrolls the step chips to 8dp above the footer divider", () => {
  it("puts the chips' bottom 8dp above the scroll area's bottom edge", () => {
    const view = 200;
    const target = cueScrollTarget({ stepY: 400, stepHeight: 100, view, content: 560 });
    expect(target + view - (400 + 100)).toBe(8);
  });

  it("never scrolls past the end or above the top", () => {
    expect(cueScrollTarget({ stepY: 400, stepHeight: 100, view: 200, content: 505 })).toBe(305);
    expect(cueScrollTarget({ stepY: 20, stepHeight: 50, view: 200, content: 300 })).toBe(0);
  });
});

describe("VC53-01: at 2x the offline banner never covers Center on me or Zoom in", () => {
  it("puts the buttons under the measured top (bar + banner), not the one-line estimate", () => {
    const input = { safeTop: 24, fontScale: 2, offline: true, tiles: false };
    // QA: the 3-line banner ends at 619 px = 236 dp; the estimate put the buttons at 202 dp.
    expect(fieldChromeTop(input)).toBeLessThan(236);
    expect(fieldControlsTop({ ...input, measuredTop: 236 })).toBe(236 + 8);
    // Before a measurement, the estimate stands; a short measurement never pulls them up.
    expect(fieldControlsTop({ ...input, measuredTop: 0 })).toBe(fieldChromeTop(input));
    expect(fieldControlsTop({ ...input, measuredTop: 100 })).toBe(fieldChromeTop(input));
  });

  it("the map screen uses it for the buttons and the zoom column", () => {
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen.match(/fieldControlsTop\(\{ safeTop, fontScale, offline: fieldOffline, tiles: tilesIncomplete, measuredTop: fieldTop \}\)/g)?.length).toBeGreaterThanOrEqual(2);
  });
});

describe("VC53-02: the 'Was here' label clears the zoom buttons", () => {
  const overlaps = (a: { left: number; top: number; width: number; height: number }, b: { left: number; top: number; width: number; height: number }) =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

  it("takes another side when the right side would sit on the zoom column (QA's 2x case)", () => {
    // Strip-centre coordinates at 2x on 411 dp: the old spot up and to the right of the pin,
    // the zoom column at the strip's top right.
    const zoom = { left: 120, top: -110, width: 48, height: 96 };
    const box = wasHereLabelBox({ origin: { x: 60, y: -60 }, pins: [], fontScale: 2, avoid: [zoom] });
    expect(overlaps(box, zoom)).toBe(false);
    // Without the zoom column, the right side is the first choice (vc53 behaviour).
    const old = wasHereLabelBox({ origin: { x: 60, y: -60 }, pins: [], fontScale: 2 });
    expect(overlaps(old, zoom)).toBe(true);
  });
});
