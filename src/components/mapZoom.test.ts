import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";
import { mapZoomButtonBox, mapZoomScale } from "@/components/mapZoom";
import { toolRowLayout } from "@/components/toolRow";

const EMULATOR_WIDTH = 1080 / (420 / 160);

function clearsTools(width: number, fontScale: number): boolean {
  const zoom = mapZoomButtonBox(fontScale, width);
  const tools = toolRowLayout(fontScale, width, zoom.columnWidth);
  const toolsRight = 16 + tools.panelWidth;
  const zoomLeft = width - 8 - zoom.columnWidth;
  return tools.fits && toolsRight <= zoomLeft && zoom.size >= 48 && zoom.fontSize <= zoom.size - 4;
}

describe("map zoom controls at large text", () => {
  it("keeps + and − inside the button and clear of the tool column", () => {
    expect(mapZoomScale(1)).toBe(1);
    expect(mapZoomScale(2)).toBe(2);
    expect(mapZoomScale(3)).toBe(2);
    const grown = mapZoomButtonBox(2, EMULATOR_WIDTH);
    expect(grown.size).toBeGreaterThanOrEqual(48);
    expect(grown.size).toBe(96);
    expect(grown.fontSize).toBeLessThanOrEqual(grown.size - 4);
    expect(grown.columnWidth).toBe(grown.size);
    expect(grown.columnHeight).toBe(grown.size * 2);
    for (const width of [360, 390, EMULATOR_WIDTH]) {
      for (const scale of [1, 1.5, 2]) {
        expect(clearsTools(width, scale)).toBe(true);
      }
    }

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain("mapZoomButtonBox(fontScale, windowSize.width)");
    expect(map).toContain("toolRowLayout(fontScale, windowSize.width, zoom.columnWidth, [listLabel, filterLabel])");
    expect(map).toContain("zoomButton: zoom.size");
    expect(map).toContain("zoomFont: zoom.fontSize");

    const canvas = readFileSync("src/components/MapCanvas.tsx", "utf8");
    expect(canvas).toContain("textZoom: 100");

    const html = buildMapHtml([
      { id: "ocotillo", name: "Ocotillo", number: 1, latitude: 31.89, longitude: -110.94, color: "#2F5D3A" },
    ]);
    expect(html).toContain('textContent = "+"');
    expect(html).toContain('textContent = "\u2212"');
    expect(html).toContain('setAttribute("aria-label", "Zoom in")');
    expect(html).toContain('setAttribute("aria-label", "Zoom out")');
    expect(html).toContain("flex-direction: column");
    expect(html).toContain("chrome.zoomButton");
    expect(html).toContain("chrome.zoomFont");
    expect(html).not.toContain('textContent = "In"');
    expect(html).not.toContain('textContent = "Out"');
  });
});
