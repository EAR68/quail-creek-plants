import { LABEL_HEIGHT, LABEL_TEXT_SIZE, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";
import { controlStackBottom } from "@/components/toolRow";

/** Open plant card cap. The body scrolls inside this. It does not change with text size. */
export const OPEN_CARD_RATIO = 0.55;
/**
 * How far a top-anchored name chip extends below the pin.
 * The radial offset hangs the whole label under the pin, so half the
 * label height leaves the longest names on the card.
 */
export function focusReach(fontScale = 1): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  const textSize = LABEL_TEXT_SIZE * scale;
  const drop = ((1.35 * 24 - 7) * textSize) / 24;
  return Math.max(SELECTED_PIN_RADIUS, Math.ceil(drop + LABEL_HEIGHT * scale));
}

/** Collapse and Close, including the card padding, at this text size. */
export function plantCardHeaderHeight(fontScale = 1): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  return Math.max(48, Math.round(48 * scale)) + 24;
}

export type PlantCardFit = {
  /** Tallest open card that still leaves the pin, chip, and 24dp. */
  maxHeight: number;
  collapsed: boolean;
  headerHeight: number;
  /** The height actually used: the header when the open card cannot fit. */
  sheetHeight: number;
  pinFits: boolean;
};

/**
 * Cap the open card at 55% of the screen. The body scrolls inside that cap.
 * Text size does not change the cap. Collapse is a user action, not a fit fallback.
 */
export function plantCardFit(
  viewportHeight: number,
  options?: { fontScale?: number; controlsBottom?: number; topInset?: number; viewportWidth?: number },
): PlantCardFit {
  const available = Math.max(0, Math.round(Number(viewportHeight) || 0));
  const scale = Math.max(1, Number(options?.fontScale) || 1);
  const headerHeight = Math.min(available, plantCardHeaderHeight(scale));
  const openCap = Math.min(available, Math.round(available * OPEN_CARD_RATIO));
  return {
    maxHeight: openCap,
    collapsed: false,
    headerHeight,
    sheetHeight: openCap,
    pinFits: available - openCap > 0,
  };
}

export function plantCardMaxHeight(
  availableHeight: number,
  options?: { fontScale?: number; topInset?: number },
): number {
  const available = Math.max(0, Math.round(Number(availableHeight) || 0));
  if (!options) return Math.round(available * OPEN_CARD_RATIO);
  return plantCardFit(available, options).sheetHeight;
}

/**
 * Collapse and Close sit on one row when both labels fit.
 * When they do not, as at large text on a phone, they stack as two full-width 48dp rows.
 * The decision is the measured widths, not the font scale by itself.
 */
export function sheetActionLayout(viewportWidth: number, fontScale = 1) {
  const scale = Math.max(1, Number(fontScale) || 1);
  const inner = Math.max(48, Math.round(viewportWidth) - 24);
  const collapse = Math.max(48, Math.ceil(128 * scale));
  const close = Math.max(48, Math.ceil(108 * scale));
  const stacked = collapse + SHEET_ACTION_GAP + close > inner;
  return {
    stacked,
    rowHeight: 48,
    collapse,
    close,
    inner,
  };
}

/**
 * Room left for the scrolling card body once the collapse bar and the card
 * padding are set aside. The collapse control stays outside the scroller.
 */
export function plantCardScrollMax(cardMax: number, barHeight: number, padding: number, gap: number): number {
  return Math.max(0, Math.round(cardMax - barHeight - padding * 2 - gap));
}

/**
 * Card and control stack for a focused plant.
 * The tool row stacks when the labels do not fit. It is never squeezed
 * onto one row, because that truncates "Show list".
 */
export function focusedMapLayout(viewportWidth: number, viewportHeight: number, fontScale = 1) {
  const scale = Math.max(1, Number(fontScale) || 1);
  const controlsBottom = controlStackBottom(viewportWidth, scale);
  const fit = plantCardFit(viewportHeight, { fontScale: scale, controlsBottom, viewportWidth });
  const actions = sheetActionLayout(viewportWidth, scale);
  return { compact: false, controlsBottom, actions, ...fit };
}

/** Wait until the card's height stops changing, then reframe the map. */
export const PLANT_CARD_SETTLE_MS = 100;

/** Space between Collapse and Close so large text cannot push them together. */
export const SHEET_ACTION_GAP = 12;
