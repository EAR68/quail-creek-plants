import {
  CHIP_EDGE_MARGIN,
  LABEL_HEIGHT,
  LABEL_TEXT_SIZE,
  MIN_MAP_VIEW,
  SELECTED_PIN_RADIUS,
} from "@/components/mapPageScript";
import { controlStackBottom } from "@/components/toolRow";

/**
 * The open plant card stays at most half the map.
 * On a short screen, or at large text, it gets shorter so the focused pin
 * and its name still fit above the card. The card body scrolls inside that cap.
 */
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
 * Cap the card by the map left under the controls.
 * The focused pin, its chip, and 24dp stay visible when that fits.
 * Otherwise the card opens as its header so Collapse and Close stay on screen.
 */
export function plantCardFit(
  viewportHeight: number,
  options?: { fontScale?: number; controlsBottom?: number; topInset?: number },
): PlantCardFit {
  const available = Math.max(0, Math.round(Number(viewportHeight) || 0));
  const scale = Math.max(1, Number(options?.fontScale) || 1);
  const controls = Math.max(0, Math.round(Number(options?.controlsBottom ?? options?.topInset) || 0));
  const band = CHIP_EDGE_MARGIN + focusReach(scale) + focusReach(scale) + CHIP_EDGE_MARGIN;
  const headerHeight = Math.min(available, plantCardHeaderHeight(scale));
  const room = Math.max(0, available - controls);
  const openCap = Math.max(0, Math.min(Math.round(available * 0.5), room - band - MIN_MAP_VIEW));
  const collapsed = openCap < headerHeight;
  const sheetHeight = Math.min(available, collapsed ? headerHeight : openCap);
  return {
    maxHeight: openCap,
    collapsed,
    headerHeight,
    sheetHeight,
    pinFits: room - sheetHeight >= band,
  };
}

export function plantCardMaxHeight(
  availableHeight: number,
  options?: { fontScale?: number; topInset?: number },
): number {
  const available = Math.max(0, Math.round(Number(availableHeight) || 0));
  if (!options) return Math.round(available * 0.5);
  return plantCardFit(available, options).sheetHeight;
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
  const fit = plantCardFit(viewportHeight, { fontScale: scale, controlsBottom });
  return { compact: false, controlsBottom, ...fit };
}

/** Wait until the card's height stops changing, then reframe the map. */
export const PLANT_CARD_SETTLE_MS = 100;

/** Space between Collapse and Close so large text cannot push them together. */
export const SHEET_ACTION_GAP = 12;
