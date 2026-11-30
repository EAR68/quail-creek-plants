/** Shown after the map itself has loaded, when pictures or names fail to arrive. */
export const TILE_BANNER = "Part of the map didn't load. Check your connection.";

export const TILE_BANNER_MARGIN = 16;

/**
 * The partial-tile banner sits just under the safe area, inset 16dp from
 * each side, above the map controls. An open plant card does not move it.
 * A control that would sit under the banner moves to the banner's bottom edge.
 */
export function tileBannerLayout(input: {
  safeTop: number;
  viewportWidth: number;
  bannerHeight: number;
  controlsTop: number;
  zoomTop: number;
  sheetHeight?: number;
}): {
  top: number;
  left: number;
  right: number;
  width: number;
  controlsTop: number;
  zoomTop: number;
} {
  const top = Math.max(0, Math.round(Number(input.safeTop) || 0));
  const height = Math.max(0, Math.round(Number(input.bannerHeight) || 0));
  const bannerBottom = top + height;
  const width = Math.max(0, Math.round(Number(input.viewportWidth) || 0) - TILE_BANNER_MARGIN * 2);
  return {
    top,
    left: TILE_BANNER_MARGIN,
    right: TILE_BANNER_MARGIN,
    width,
    controlsTop: input.controlsTop < bannerBottom ? bannerBottom : input.controlsTop,
    zoomTop: input.zoomTop < bannerBottom ? bannerBottom : input.zoomTop,
  };
}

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

/**
 * "Part of the map didn't load" stays at least this long once shown, so it can be
 * read; a quick tiles-ready used to clear it in under a second (VC54-04).
 */
export const TILE_BANNER_MIN_MS = 8_000;

/** How long to wait before clearing the banner on tiles-ready: 0 once it has been up long enough. */
export function tileBannerHideDelay(shownAt: number | null, now: number, min = TILE_BANNER_MIN_MS): number {
  if (shownAt == null || !Number.isFinite(shownAt)) return 0;
  return Math.max(0, Math.round(shownAt + min - now));
}
