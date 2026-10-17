import {
  CHIP_EDGE_MARGIN,
  LABEL_HEIGHT,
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
 * How far a name chip beside the pin extends above and below its center.
 * The chip stays beside the pin, so the camera reserves half its height.
 */
export function focusReach(fontScale = 1): number {
  const scale = Math.max(1, Number(fontScale) || 1);
  const chipHeight = LABEL_HEIGHT * scale + 12;
  return Math.max(SELECTED_PIN_RADIUS, Math.ceil(chipHeight / 2 + 8));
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
 * On a short screen at large text the stacked toolbar and the chip cannot
 * share the map. The toolbar then becomes one 48dp row so the pin still fits.
 */
export function focusedMapLayout(viewportWidth: number, viewportHeight: number, fontScale = 1) {
  const scale = Math.max(1, Number(fontScale) || 1);
  const stackedBottom = controlStackBottom(viewportWidth, scale);
  const stacked = plantCardFit(viewportHeight, { fontScale: scale, controlsBottom: stackedBottom });
  const compact = scale >= 1.5 && !stacked.pinFits;
  const controlsBottom = compact ? controlStackBottom(viewportWidth, scale, 0, true) : stackedBottom;
  const fit = compact ? plantCardFit(viewportHeight, { fontScale: scale, controlsBottom }) : stacked;
  return { compact, controlsBottom, ...fit };
}

/** Wait until the card's height stops changing, then reframe the map. */
export const PLANT_CARD_SETTLE_MS = 100;

/** Space between Collapse and Close so large text cannot push them together. */
export const SHEET_ACTION_GAP = 12;
