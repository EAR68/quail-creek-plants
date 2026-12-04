/** Button labels on the map. None of these may break onto a second line. */
export const MAP_TOOL_LABELS = ["Show list", "Hide list", "Filters", "Filters on"] as const;

const PAD_X = 16;
const LABEL_SLACK = 4;
const GAP = 8;
const MIN_TAP = 48;
export const MAP_TOOL_MIN_HEIGHT = 56;
/** Show list and Filters. The border is saguaro, and the shadow is only enough to lift them off the map. */
export const MAP_TOOL_FACE = {
  borderWidth: 2,
  borderColor: "#2F5D3A",
  minHeight: MAP_TOOL_MIN_HEIGHT,
  shadowColor: "#1C140E",
  shadowOffset: { width: 0, height: 1 },
  shadowOpacity: 0.18,
  shadowRadius: 2,
  elevation: 2,
} as const;
const COLUMN_LEFT = 16;
/** The map's zoom column is this far from the right edge (chrome.rightInset). */
const ZOOM_RIGHT = 8;
/** MapLibre puts a 10px margin on each control in the top-right corner, and a 2px outline round the group (VC50 item 8). */
const ZOOM_CTRL_MARGIN = 10;
const ZOOM_OUTLINE = 2;
/** Clear space between Center on me and the zoom column. */
const CENTER_GAP = 16;
/** Measured at 20px semibold, the button type size, then scaled with the phone text. */
const LABEL_PX: Record<string, number> = {
  "Show list": 88,
  "Hide list": 78,
  Filters: 61,
  "Filters on": 91,
};

export function toolLabelWidth(label: string, fontScale: number): number {
  const scale = Math.max(Number(fontScale) || 1, 0.85);
  const base = LABEL_PX[label] ?? Math.ceil(label.length * 10);
  return Math.ceil(base * scale);
}

export function toolButtonWidth(label: string, fontScale: number): number {
  return Math.max(MIN_TAP, toolLabelWidth(label, fontScale) + PAD_X * 2 + LABEL_SLACK);
}

function toolPairWidth(left: string, right: string, fontScale: number): number {
  return toolButtonWidth(left, fontScale) + GAP + toolButtonWidth(right, fontScale);
}

/**
 * At normal text, Show list and Filters share one row and each label fits.
 * At large text the row may become two rows, and each label still fits on one line.
 * 48dp is the shortest target.
 *
 * `labels` are the two buttons on screen. The row stacks only when that pair is
 * wider than the room under Center on me. It used to stack whenever the widest
 * pair (Show list + Filters on) missed that room, so at 1.3x on a 411dp phone
 * Show list and Filters (which do fit) became two half-width rows.
 */
export function toolRowLayout(
  fontScale: number,
  viewportWidth = 390,
  zoomWidth = 48,
  labels: readonly [string, string] = ["Show list", "Filters"],
) {
  const reserve = Math.max(MIN_TAP, Math.round(Number(zoomWidth) || MIN_TAP));
  // VC55-02: the zoom card owns a right column (its drawn width plus its 16dp right margin).
  // Both the top stack (Field check, Center on me) and Show list / Filters stop CENTER_GAP left of it,
  // at every text scale. Before, Show list / Filters only reserved the bare button width, so at 1.3x
  // the side-by-side row (and Center on me, which follows it) reached to 2dp from the card.
  const centerRoom = Math.round(viewportWidth) - COLUMN_LEFT - ZOOM_RIGHT - ZOOM_CTRL_MARGIN - reserve - ZOOM_OUTLINE - CENTER_GAP;
  const maxWidth = Math.max(MIN_TAP, centerRoom);
  const widths = MAP_TOOL_LABELS.map((label) => toolButtonWidth(label, fontScale));
  const longest = Math.max(...widths);
  const sideBySide = Math.max(
    toolPairWidth("Show list", "Filters", fontScale),
    toolPairWidth("Show list", "Filters on", fontScale),
    toolPairWidth("Hide list", "Filters", fontScale),
    toolPairWidth("Hide list", "Filters on", fontScale),
  );
  const shown = toolPairWidth(labels[0], labels[1], fontScale);
  const stacked = shown > maxWidth;
  // When every pair fits, the panel stays wide enough for Filters on so the row
  // does not jump. When only the pair on screen fits, the panel is the room
  // under Center on me (never the wider pair, which would cross the zoom gap).
  const panelWidth = stacked ? Math.min(maxWidth, Math.max(longest, MIN_TAP)) : Math.min(maxWidth, sideBySide);
  const fits = MAP_TOOL_LABELS.every((label) => toolLabelWidth(label, fontScale) <= panelWidth - PAD_X * 2);
  // At large text, Center on me gets the whole top row left of the zoom column so it stays on one line.
  // The zoom column sits ZOOM_RIGHT from the edge; keep a 16dp gap to it.
  // At large text, once the buttons stack, or when a wider pair would not fit beside
  // them, it takes exactly the room left of the zoom column: never wider, so the
  // 16dp gap holds (VC50 item 8, VC55-02).
  const centerWidth = Number(fontScale) >= 1.5 || stacked || sideBySide > maxWidth ? centerRoom : Math.min(panelWidth, centerRoom);
  return {
    panelWidth,
    centerWidth,
    stacked,
    minHeight: MAP_TOOL_MIN_HEIGHT,
    gap: GAP,
    fits,
    /** Widest Show list / Hide list + Filters / Filters on pair. */
    sideBySide,
    /** Room under Center on me, left of the zoom card and its gap. */
    room: maxWidth,
  };
}

/**
 * While a Field check spot card is open, Show list and Filters share one row
 * under Center on me (VC53 item 1a). At large text their labels are capped at
 * the biggest scale (1.3x at most) that still fits side by side.
 */
export function fieldCardToolRow(fontScale: number, viewportWidth = 390, zoomWidth = 48) {
  const full = Math.max(1, Number(fontScale) || 1);
  const tries = [Math.min(full, 1.3), 1.2, 1.1, 1].filter((scale) => scale <= Math.min(full, 1.3));
  // At 1.5x up Center on me fixes the column width; the row must fit it, or
  // Filters' right border is clipped (emulator 2x recheck).
  const column = full >= 1.5 ? toolRowLayout(full, viewportWidth, zoomWidth).centerWidth : Infinity;
  for (const scale of tries) {
    const layout = toolRowLayout(scale, viewportWidth, zoomWidth);
    // Every label pair has to fit. Show list + Filters alone can fit at 1.3x
    // while Filters on still clips the right border (emulator 2x recheck).
    if (layout.sideBySide <= layout.room && layout.panelWidth <= column) {
      return { ...layout, centerWidth: full >= 1.5 ? column : layout.centerWidth, labelScale: scale };
    }
  }
  return { ...toolRowLayout(full, viewportWidth, zoomWidth), labelScale: full };
}

/** Right edge of the control column at normal text, in screen pixels. */
export const NORMAL_CONTROLS_RIGHT = COLUMN_LEFT + toolRowLayout(1, 390).panelWidth;

/**
 * Bottom of the title, Center on me, and the tool row before onLayout runs.
 * A wrapped tool row adds a second 48dp line.
 */
export function controlStackBottom(viewportWidth: number, fontScale: number, safeTop = 0, compact = false): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  const tools = toolRowLayout(scale, viewportWidth);
  const title = Math.max(48, Math.ceil(36 * scale));
  const center = scale >= 1.5 ? Math.max(96, Math.ceil(48 * scale)) : 56;
  const toolRows = compact || !tools.stacked ? 1 : 2;
  const toolBlock = toolRows * tools.minHeight + (toolRows - 1) * tools.gap;
  return Math.round(Math.max(0, safeTop)) + 12 + title + 8 + center + 8 + toolBlock;
}
