import { LABEL_HEIGHT, LABEL_TEXT_SIZE, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";
import { controlStackBottom } from "@/components/toolRow";

/** Open plant card cap. The body scrolls inside this. It does not change with text size. */
export const OPEN_CARD_RATIO = 0.5;
/** Plant photo on the card. It stays this size and is not cropped to fit a column. */
export const CARD_THUMB = 72;
/** Horizontal padding of the card, and the gap between the photo, the name, and Close. */
export const CARD_PAD = 12;
export const CARD_GAP = 12;
/** Room between card text and the persistent scrollbar. */
export const CARD_SCROLL_GUTTER = 12;
/**
 * "✕ Close" at 20px semibold, the button type size.
 * Measured the same way as the map tool labels, then scaled with the phone text.
 */
export const CLOSE_LABEL_PX = 73;
const CLOSE_PAD_X = 16;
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

/** Close is 48dp, or taller when the label's line height grows. */
export function closeControlHeight(fontScale = 1): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  return Math.max(48, Math.ceil(30 * scale));
}

/** Width of the outlined ✕ Close control at this text size. */
export function closeControlWidth(fontScale = 1): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  return Math.max(48, Math.ceil(CLOSE_LABEL_PX * scale + CLOSE_PAD_X));
}

export type PlantCardFit = {
  /** Tallest open card. The body scrolls inside it. */
  maxHeight: number;
  headerHeight: number;
  /** The height the camera treats as covered by the card. */
  sheetHeight: number;
  pinFits: boolean;
};

/**
 * Cap the open card at half the map height. The body scrolls inside that cap.
 * Text size does not change the cap. The card is open or closed, never collapsed.
 */
export function plantCardFit(
  viewportHeight: number,
  options?: { fontScale?: number; controlsBottom?: number; topInset?: number; viewportWidth?: number },
): PlantCardFit {
  const available = Math.max(0, Math.round(Number(viewportHeight) || 0));
  const scale = Math.max(1, Number(options?.fontScale) || 1);
  const headerHeight = Math.min(available, closeControlHeight(scale));
  const openCap = Math.min(available, Math.round(available * OPEN_CARD_RATIO));
  return {
    maxHeight: openCap,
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

export type CardHeaderLayout = {
  /** Close is its own row, and the photo sits under the scientific name. */
  stacked: boolean;
  closeOnOwnRow: boolean;
  thumbBelowName: boolean;
  closeWidth: number;
  /** Width left for the name when the photo and Close share its row. */
  nameWidth: number;
  inner: number;
  rowMinHeight: number;
};

/**
 * Close sits on the right of the name row while the name column keeps about
 * 60% of the width beside the 72dp photo. When the scaled Close label would
 * leave less than that, as at 2x, Close takes a full-width row above the name
 * and the photo drops to its own row. The check is those widths, not the font scale.
 */
export function cardHeaderLayout(viewportWidth: number, fontScale = 1): CardHeaderLayout {
  const inner = Math.max(48, Math.round(viewportWidth) - CARD_PAD * 2);
  const closeWidth = closeControlWidth(fontScale);
  const beside = Math.max(0, inner - CARD_THUMB - CARD_GAP);
  const nameWidth = beside - CARD_GAP - closeWidth;
  const stacked = nameWidth < Math.round(beside * 0.6);
  return {
    stacked,
    closeOnOwnRow: stacked,
    thumbBelowName: stacked,
    closeWidth,
    nameWidth: stacked ? inner : Math.max(0, nameWidth),
    inner,
    rowMinHeight: 48,
  };
}

/**
 * Room left for the scrolling card body once the pinned header and the card
 * padding are set aside. Close stays outside the scroller.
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
  const header = cardHeaderLayout(viewportWidth, scale);
  return { compact: false, controlsBottom, header, ...fit };
}

/** Wait until the card's height stops changing, then reframe the map. */
export const PLANT_CARD_SETTLE_MS = 100;
