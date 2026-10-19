import { describe, expect, it } from "vitest";

import { TILE_BANNER, isTileOrGlyphError, reduceTileNotice } from "@/components/mapTiles";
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
    expect(TILE_BANNER.length).toBeGreaterThan(20);
    expect(TILE_BANNER).not.toMatch(/automatically/);
  });
});
