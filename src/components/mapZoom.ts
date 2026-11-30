import { MAP_TOOL_LABELS, toolButtonWidth } from "@/components/toolRow";

/** Full size through font scale 2. Larger text stays at this cap so the column can stack. */
export const MAP_ZOOM_FONT_CAP = 2;
export const MAP_ZOOM_MIN = 48;

const COLUMN_LEFT = 16;
const ZOOM_RIGHT_INSET = 8;
/** MapLibre's 10px control margin plus the group's 2px outline on both sides. */
const ZOOM_CARD_EXTRA = 10 + 2 + 2;
const CENTER_GAP = 16;

export function mapZoomScale(fontScale: number): number {
  const scale = Number(fontScale);
  const safe = Number.isFinite(scale) && scale > 0 ? Math.max(scale, 1) : 1;
  return Math.min(safe, MAP_ZOOM_FONT_CAP);
}

/**
 * Zoom in / Zoom out. The glyph grows with text until 1.5x, and the column
 * stops before it meets Show list, Filters, or Center on me.
 */
export function mapZoomButtonBox(fontScale: number, viewportWidth: number): {
  size: number;
  fontSize: number;
  columnWidth: number;
  columnHeight: number;
} {
  const preferred = Math.round(MAP_ZOOM_MIN * mapZoomScale(fontScale));
  const longest = Math.max(...MAP_TOOL_LABELS.map((label) => toolButtonWidth(label, fontScale)));
  // The card's drawn column: rightInset + MapLibre's 10px margin + a 2px outline each side, and the
  // 16dp gap to the tools (VC55-02). The widest tool label must still fit left of it.
  const room = Math.floor(viewportWidth - ZOOM_RIGHT_INSET - ZOOM_CARD_EXTRA - CENTER_GAP - COLUMN_LEFT - longest);
  const size = Math.max(MAP_ZOOM_MIN, Math.min(preferred, Math.max(room, MAP_ZOOM_MIN)));
  const fontSize = Math.min(size - 8, Math.max(22, Math.round(size * 0.62)));
  return { size, fontSize, columnWidth: size, columnHeight: size * 2 };
}

/** Field check keeps In and Out at 48dp each, 8dp from the right, at any text size (VC47-05). */
export function fieldZoomBox(): { size: number; fontSize: number; columnWidth: number; columnHeight: number } {
  return { size: MAP_ZOOM_MIN, fontSize: 30, columnWidth: MAP_ZOOM_MIN, columnHeight: MAP_ZOOM_MIN * 2 };
}
