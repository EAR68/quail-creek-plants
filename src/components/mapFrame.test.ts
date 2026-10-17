import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  CHIP_EDGE_MARGIN,
  MIN_MAP_VIEW,
  SELECTED_CHIP_REACH,
  SELECTED_PIN_RADIUS,
  clampMapPadding,
  closeNeighborPlan,
  clusterFullyInView,
  focusPadding,
  overlapMeters,
  plantCountPhrase,
  zoomToSeparate,
} from "@/components/mapPageScript";
import { NORMAL_CONTROLS_RIGHT } from "@/components/toolRow";
import { cardHeaderLayout } from "@/components/plantCard";
import { mapChrome, mapPadding } from "@/components/safeInset";

const here = dirname(fileURLToPath(import.meta.url));

describe("focused pin framing", () => {
  it("treats plants that still overlap at max zoom as too close to draw apart", () => {
    const latitude = 31.89;
    expect(overlapMeters(19, latitude)).toBeGreaterThan(3.2);
    expect(overlapMeters(19, latitude)).toBeLessThan(12.3);
    expect(zoomToSeparate(12.3, latitude)).toBeGreaterThan(17);
    expect(zoomToSeparate(12.3, latitude)).toBeLessThanOrEqual(19);
  });

  it("keeps the selected pin clear of the controls and its name chip on screen", () => {
    const width = 390;
    const height = 844;
    const fitted = focusPadding(mapPadding(mapChrome(0)), { width, height });
    const pinX = (fitted.left + (width - fitted.right)) / 2;
    expect(fitted.left + fitted.right).toBeLessThanOrEqual(width - MIN_MAP_VIEW);
    expect(fitted.top + fitted.bottom).toBeLessThanOrEqual(height - MIN_MAP_VIEW);
    expect(fitted.left).toBeGreaterThanOrEqual(NORMAL_CONTROLS_RIGHT);
    expect(pinX + SELECTED_PIN_RADIUS).toBeLessThanOrEqual(width - CHIP_EDGE_MARGIN);
    expect(pinX - SELECTED_CHIP_REACH).toBeGreaterThanOrEqual(CHIP_EDGE_MARGIN);
  });

  it("scales padding down so it always leaves a usable map", () => {
    const raw = { top: 900, left: 500, right: 400, bottom: 800 };
    const fitted = clampMapPadding(raw, { width: 390, height: 600 }, MIN_MAP_VIEW);
    expect(fitted.left + fitted.right).toBeLessThanOrEqual(390 - MIN_MAP_VIEW);
    expect(fitted.top + fitted.bottom).toBeLessThanOrEqual(600 - MIN_MAP_VIEW);
    expect(fitted.top / fitted.bottom).toBeCloseTo(raw.top / raw.bottom, 1);
    expect(fitted.left / fitted.right).toBeCloseTo(raw.left / raw.right, 1);
    const open = focusPadding(mapPadding({ ...mapChrome(0), sheetHeight: 900, toolsTop: 700 }), {
      width: 390,
      height: 500,
    });
    expect(open.top + open.bottom).toBeLessThan(500);
    expect(open.left + open.right).toBeLessThan(390);
  });
});

describe("nearby pins and clusters", () => {
  it("draws a single hidden neighbor as its own pin and fixes the plural", () => {
    expect(closeNeighborPlan(0)).toBe("none");
    expect(closeNeighborPlan(1)).toBe("offset-pin");
    expect(closeNeighborPlan(2)).toBe("badge");
    expect(plantCountPhrase(1)).toBe("1 plant");
    expect(plantCountPhrase(2)).toBe("2 plants");
  });

  it("keeps a cluster that sits under the title fully inside the padded map", () => {
    const size = { width: 390, height: 844 };
    const pad = { top: 120, left: 216, right: 80, bottom: 360 };
    expect(clusterFullyInView(40, 20, 24, size, pad)).toBe(false);
    expect(clusterFullyInView(280, 220, 24, size, pad)).toBe(true);
    expect(clusterFullyInView(280, -400, 24, size, pad)).toBe(true);
  });
});

describe("map card copy", () => {
  it("strips caution prefixes on the pin card and does not call a cluster too close", () => {
    const source = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(source).toContain("calloutBody");
    expect(source).toContain("⚠️ CAUTION");
    expect(source).toContain("⚠️ DANGER");
    expect(source).toContain("at this spot");
    expect(source).not.toContain("too close to show as separate pins");
  });
});

describe("plant card actions", () => {
  it("keeps Close as the only card control and stacks it when the name column is tight", () => {
    const source = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(source).toContain("✕ Close");
    expect(source).toContain("borderColor: theme.colors.ink");
    expect(source).not.toContain("Collapse");
    expect(source).not.toContain("Expand ");
    expect(source).not.toContain("sheetOpen");
    expect(cardHeaderLayout(390, 1).stacked).toBe(false);
    expect(cardHeaderLayout(390, 2).closeOnOwnRow).toBe(true);
    expect(cardHeaderLayout(390, 2).thumbBelowName).toBe(true);
    expect(cardHeaderLayout(390, 2).rowMinHeight).toBe(48);
  });
});
