import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { mapZoomButtonBox } from "@/components/mapZoom";
import { MAP_TOOL_FACE, toolButtonWidth, toolLabelWidth, toolRowLayout } from "@/components/toolRow";

const here = dirname(fileURLToPath(import.meta.url));

describe("map tool row", () => {
  it("fits Show list and Filters on one row at normal text on a 390px screen", () => {
    const row = toolRowLayout(1, 390);
    expect(row.stacked).toBe(false);
    expect(row.minHeight).toBeGreaterThanOrEqual(48);
    expect(row.fits).toBe(true);
    expect(row.panelWidth).toBeGreaterThanOrEqual(
      toolButtonWidth("Show list", 1) + row.gap + toolButtonWidth("Filters on", 1),
    );
    expect(toolLabelWidth("Show list", 1)).toBeLessThanOrEqual(toolButtonWidth("Show list", 1) - 8);
    const source = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(source).toContain("useWindowDimensions");
    expect(source).toContain("toolRowLayout(fontScale, windowSize.width, zoom.columnWidth, [listLabel, filterLabel])");
    expect(source).toContain('alignSelf: "flex-start"');
    expect(source).toContain('flexBasis: tools.stacked ? "100%" : 0');
    expect(source).not.toContain("width: 200");
    expect(source).not.toContain("toolRowCompact");
    expect(source).not.toContain("numberOfLines={1}");
  });

  it("may wrap to two rows at large text without breaking a label", () => {
    const row = toolRowLayout(2, 390);
    expect(row.stacked).toBe(true);
    expect(row.fits).toBe(true);
    expect(row.minHeight).toBeGreaterThanOrEqual(48);
    expect(row.panelWidth).toBeGreaterThanOrEqual(toolButtonWidth("Filters on", 2));
    for (const label of ["Show list", "Hide list", "Filters", "Filters on"]) {
      expect(toolLabelWidth(label, 2)).toBeLessThanOrEqual(row.panelWidth - 8);
    }
  });
});

describe("narrow phones", () => {
  it("stacks the tool row on a 360dp screen at 1.5x and 2x", () => {
    for (const scale of [1.5, 2]) {
      const row = toolRowLayout(scale, 360);
      const room = 360 - 16 - 48 - 16;
      expect(row.stacked).toBe(true);
      expect(row.fits).toBe(true);
      expect(row.panelWidth).toBeLessThanOrEqual(room);
      expect(row.panelWidth).toBeGreaterThanOrEqual(toolButtonWidth("Filters on", scale));
      expect(toolButtonWidth("Show list", scale) + row.gap + toolButtonWidth("Filters on", scale)).toBeGreaterThan(room);
    }
  });
});

describe("map tool button face", () => {
  it("gives Show list and Filters a green border, a slight shadow, and 56dp height", () => {
    expect(MAP_TOOL_FACE).toMatchObject({
      borderWidth: 2,
      borderColor: "#2F5D3A",
      minHeight: 56,
    });
    expect(MAP_TOOL_FACE.shadowOpacity).toBeGreaterThan(0);
    expect(MAP_TOOL_FACE.elevation).toBeGreaterThan(0);
    const map = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(map).toContain("MAP_TOOL_FACE");
    expect(toolRowLayout(1, 390).minHeight).toBe(56);
    const toolStyle = map.slice(map.indexOf("tool: {"), map.indexOf("panel:"));
    expect(toolStyle).toContain("paddingHorizontal: 16");
    expect(toolStyle).toContain('alignItems: "center"');
    expect(toolStyle).toContain('justifyContent: "center"');
    expect(map).toContain("styles.toolLabel");
    expect(map.slice(map.indexOf("toolLabel:"), map.indexOf("toolLabel:") + 120)).toContain('textAlign: "center"');
  });
});

describe("outlined buttons", () => {
  it("does not underline bordered buttons, and keeps the underline on View", () => {
    const map = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    const filters = readFileSync(join(here, "PlantFilters.tsx"), "utf8");
    const nearMe = readFileSync(join(here, "../app/(tabs)/index.tsx"), "utf8");
    const row = readFileSync(join(here, "PlantRow.tsx"), "utf8");
    expect(map).not.toContain('textDecorationLine: "underline"');
    expect(filters).not.toContain('textDecorationLine: "underline"');
    expect(nearMe).not.toContain('textDecorationLine: "underline"');
    expect(row).toContain('textDecorationLine: "underline"');
  });
});

describe("1.3x: Show list and Filters stay side by side when they fit under Center on me", () => {
  // The widest pair is Show list + Filters on. At 1.3x that pair is a few dp
  // past the room, so the old rule stacked the shorter Show list + Filters pair
  // into two rows, each about half of Center on me.
  it("keeps Show list and Filters on one row at 1.3x on 411dp and 390dp", () => {
    for (const width of [411, 390]) {
      const zoom = mapZoomButtonBox(1.3, width);
      const row = toolRowLayout(1.3, width, zoom.columnWidth);
      const shown = toolButtonWidth("Show list", 1.3) + row.gap + toolButtonWidth("Filters", 1.3);
      expect(shown).toBeLessThanOrEqual(row.room);
      expect(row.stacked).toBe(false);
      expect(row.panelWidth).toBe(row.centerWidth);
      expect(row.panelWidth).toBeGreaterThanOrEqual(shown);
      expect(row.panelWidth).toBeLessThanOrEqual(row.room);
    }
  });

  it("treats Android's 1.2999999523 the same as 1.3x", () => {
    const zoom = mapZoomButtonBox(1.2999999523, 411);
    const reported = toolRowLayout(1.2999999523, 411, zoom.columnWidth);
    const exact = toolRowLayout(1.3, 411, mapZoomButtonBox(1.3, 411).columnWidth);
    expect(reported.stacked).toBe(false);
    expect(reported.stacked).toBe(exact.stacked);
    expect(reported.panelWidth).toBe(exact.panelWidth);
  });

  it("stacks at 1.3x when the pair on screen does not fit (360dp, or Filters on)", () => {
    const narrow = mapZoomButtonBox(1.3, 360);
    expect(toolRowLayout(1.3, 360, narrow.columnWidth).stacked).toBe(true);
    const zoom = mapZoomButtonBox(1.3, 411);
    const filtersOn = toolRowLayout(1.3, 411, zoom.columnWidth, ["Show list", "Filters on"]);
    expect(filtersOn.stacked).toBe(true);
    expect(toolButtonWidth("Show list", 1.3) + filtersOn.gap + toolButtonWidth("Filters on", 1.3)).toBeGreaterThan(filtersOn.room);
  });

  it("does not change 1x, 1.5x, or 2x", () => {
    for (const width of [411, 390, 360]) {
      const one = toolRowLayout(1, width, mapZoomButtonBox(1, width).columnWidth);
      expect(one.stacked).toBe(false);
      expect(one.centerWidth).toBe(one.panelWidth);
      for (const scale of [1.5, 2]) {
        const row = toolRowLayout(scale, width, mapZoomButtonBox(scale, width).columnWidth);
        expect(row.stacked).toBe(true);
        expect(row.centerWidth).toBeGreaterThan(row.panelWidth);
      }
    }
  });
});

describe("VC55-02: a reserved right column for the resident zoom card", () => {
  // The zoom card is drawn at rightInset 8 + MapLibre's 10px margin, with a 2px outline:
  // its outer edge is 16dp from the right. The reserved column is the card plus that margin.
  for (const width of [411, 390, 360]) {
    for (const scale of [1, 1.3, 1.5, 2]) {
      it(`at ${scale}x on ${width}dp, Field check / Center on me and Show list / Filters end at least 8dp left of the zoom card`, async () => {
        const { mapZoomButtonBox } = await import("@/components/mapZoom");
        const zoom = mapZoomButtonBox(scale, width);
        const row = toolRowLayout(scale, width, zoom.columnWidth);
        const cardLeft = width - 16 - (zoom.columnWidth + 4);
        expect(cardLeft - (16 + row.centerWidth)).toBeGreaterThanOrEqual(8);
        expect(cardLeft - (16 + row.panelWidth)).toBeGreaterThanOrEqual(8);
        expect(row.fits).toBe(true);
      });
    }
  }
});
