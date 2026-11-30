import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";

import { TILE_BANNER, isTileOrGlyphError, reduceTileNotice, tileBannerLayout } from "@/components/mapTiles";
import { attributionBottom, attributionCompact } from "@/components/mapAttribution";
import { reduceMapMessage } from "@/components/mapStatus";

describe("tile and glyph failures after load", () => {
  it("notices a tile or glyph failure without replacing the map", () => {
    expect(isTileOrGlyphError("AJAXError: Failed to fetch (0): https://tiles.openfreemap.org/fonts/glyphs.pbf")).toBe(
      true,
    );
    expect(isTileOrGlyphError("Failed to fetch tile")).toBe(true);
    expect(isTileOrGlyphError("offline")).toBe(true);
    expect(isTileOrGlyphError("webgl context lost")).toBe(false);
    const loaded = { loaded: true, failed: false, reason: "" };
    expect(reduceMapMessage(loaded, { type: "error", reason: "Failed to fetch", fatal: true })).toEqual(loaded);
    expect(reduceTileNotice("clear", "incomplete")).toBe("incomplete");
    expect(reduceTileNotice("incomplete", "ready")).toBe("clear");
    expect(TILE_BANNER).toBe("Part of the map didn't load. Check your connection.");
  });

  it("R4-02 puts the banner under the safe area and keeps attribution clear of the card", () => {
    const open = tileBannerLayout({
      safeTop: 47,
      viewportWidth: 390,
      bannerHeight: 72,
      controlsTop: 59,
      zoomTop: 59,
      sheetHeight: 280,
    });
    const closed = tileBannerLayout({
      safeTop: 47,
      viewportWidth: 390,
      bannerHeight: 72,
      controlsTop: 59,
      zoomTop: 200,
      sheetHeight: 0,
    });
    expect(open.top).toBe(47);
    expect(open.left).toBe(16);
    expect(open.right).toBe(16);
    expect(open.width).toBe(358);
    expect(open.controlsTop).toBe(119);
    expect(open.zoomTop).toBe(119);
    expect(closed.zoomTop).toBe(200);
    expect(open.top).toBe(closed.top);
    expect(attributionBottom(0)).toBe(8);
    expect(attributionBottom(280)).toBe(288);

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain('accessibilityRole="alert"');
    expect(map).not.toContain("sheetCover + 12");
    const plantMap = readFileSync("src/components/PlantMap.tsx", "utf8");
    expect(plantMap).toContain('accessibilityRole="alert"');
    const html = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(html).toContain("placeAttribution");
    expect(html).toContain("font-weight:400");
    expect(html).toContain("maplibregl-compact");
    expect(html).not.toContain("font:700 16px");
    const attribution = readFileSync("src/components/mapAttribution.ts", "utf8");
    expect(attribution).toContain(".maplibregl-ctrl-bottom-right");
    // Only the corner box is moved; since VC54-02 the (i) button is measured, never restyled.
    expect(attribution).not.toMatch(/maplibregl-ctrl-attrib(?!-button)/);
    expect(attribution).not.toMatch(/button\.style/);
    expect(attributionCompact(1)).toBe(false);
    expect(attributionCompact(1.5)).toBe(true);
    expect(attributionCompact(2)).toBe(true);
  });
});
