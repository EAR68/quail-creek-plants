import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { centerButtonLines } from "@/components/centerControl";
import { toolRowLayout } from "@/components/toolRow";

describe("Center on me at large text (UI Designer vc48 #4)", () => {
  it("at 2x spans the top row and stays 16dp clear of the zoom column (VC49 cosmetic)", () => {
    const tools = toolRowLayout(2, 390, 56);
    // The zoom column sits 8dp from the right edge (chrome.rightInset), plus
    // MapLibre's 10px control margin and the group's 2px outline (VC50 item 8).
    const zoomLeft = 390 - 8 - 10 - 56 - 2;
    expect(zoomLeft - (16 + tools.centerWidth)).toBe(16);
    expect(tools.centerWidth).toBeGreaterThan(tools.panelWidth);
    expect(centerButtonLines(2, tools.centerWidth)).toBe(1);
  });

  it("at normal text keeps the column width", () => {
    const tools = toolRowLayout(1, 390, 48);
    expect(tools.centerWidth).toBe(tools.panelWidth);
  });

  it("Show list and Filters stay on the row below at the tool column width, and pins only avoid that column", () => {
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain("width: tools.centerWidth, opacity: browseOpacity");
    expect(map).toContain("<View style={[styles.toolRow, { width: tools.panelWidth }]}>");
    const layout = map.slice(map.indexOf("function onControlsLayout"), map.indexOf("function tabBarOverlap"));
    expect(layout).toContain("event.nativeEvent.layout.x + tools.panelWidth");
  });
});
