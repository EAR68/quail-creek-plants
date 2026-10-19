/** Shown after the map itself has loaded, when pictures or names fail to arrive. */
export const TILE_BANNER = "The map picture is incomplete. Check your connection.";

/**
 * Tile, glyph, and sprite fetches fail with these messages. A style or WebGL
 * failure before the first load is a different, full-screen fallback.
 */
export function isTileOrGlyphError(text: string): boolean {
  return /glyph|sprite|\btile\b|ajaxerror|failed to fetch|network error|offline/i.test(text);
}

export const tileErrorTestSource = `function isTileOrGlyphError(text) {
  return /glyph|sprite|\\btile\\b|ajaxerror|failed to fetch|network error|offline/i.test(String(text || ""));
}`;

export type TileNotice = "clear" | "incomplete";

/** One notice when pictures fail, cleared when a later idle says the tiles loaded. */
export function reduceTileNotice(notice: TileNotice, event: "incomplete" | "ready"): TileNotice {
  if (event === "incomplete") return "incomplete";
  return "clear";
}
