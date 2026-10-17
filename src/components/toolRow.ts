/** Button labels on the map. None of these may break onto a second line. */
export const MAP_TOOL_LABELS = ["Show list", "Hide list", "Filters", "Filters on"] as const;

const PAD_X = 4;
const LABEL_SLACK = 4;
const GAP = 8;
const MIN_TAP = 48;
const COLUMN_LEFT = 16;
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

/**
 * At normal text, Show list and Filters share one row and each label fits.
 * At large text the row may become two rows, and each label still fits on one line.
 * 48dp is the shortest target.
 */
export function toolRowLayout(fontScale: number, viewportWidth = 390) {
  const maxWidth = Math.max(MIN_TAP, Math.round(viewportWidth) - COLUMN_LEFT - 48 - 16);
  const widths = MAP_TOOL_LABELS.map((label) => toolButtonWidth(label, fontScale));
  const longest = Math.max(...widths);
  const sideBySide = Math.max(
    toolButtonWidth("Show list", fontScale) + GAP + toolButtonWidth("Filters", fontScale),
    toolButtonWidth("Show list", fontScale) + GAP + toolButtonWidth("Filters on", fontScale),
    toolButtonWidth("Hide list", fontScale) + GAP + toolButtonWidth("Filters", fontScale),
    toolButtonWidth("Hide list", fontScale) + GAP + toolButtonWidth("Filters on", fontScale),
  );
  const stacked = sideBySide > maxWidth;
  const panelWidth = stacked ? Math.min(maxWidth, Math.max(longest, MIN_TAP)) : sideBySide;
  const fits = MAP_TOOL_LABELS.every((label) => toolLabelWidth(label, fontScale) <= panelWidth - PAD_X * 2);
  return {
    panelWidth,
    stacked,
    minHeight: MIN_TAP,
    gap: GAP,
    fits,
  };
}

/** Right edge of the control column at normal text, in screen pixels. */
export const NORMAL_CONTROLS_RIGHT = COLUMN_LEFT + toolRowLayout(1, 390).panelWidth;
