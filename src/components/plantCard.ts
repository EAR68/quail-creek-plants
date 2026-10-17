import { CARD_MARGIN, LABEL_HEIGHT, MIN_MAP_VIEW, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";

/**
 * The open plant card stays at most half the map.
 * On a short screen, or at large text, it gets shorter so the focused pin
 * and its name still fit above the card. The card body scrolls inside that cap.
 */
export function plantCardMaxHeight(
  availableHeight: number,
  options?: { fontScale?: number; topInset?: number },
): number {
  const available = Math.max(0, Math.round(Number(availableHeight) || 0));
  const half = Math.round(available * 0.5);
  if (!options) return half;
  const scale = Math.max(1, Number(options.fontScale) || 1);
  const top = Math.max(0, Math.round(Number(options.topInset) || 0));
  const clearance = SELECTED_PIN_RADIUS + Math.ceil(LABEL_HEIGHT * scale) + CARD_MARGIN + MIN_MAP_VIEW;
  const fit = available - top - clearance;
  return Math.max(0, Math.min(half, fit));
}

/**
 * Room left for the scrolling card body once the collapse bar and the card
 * padding are set aside. The collapse control stays outside the scroller.
 */
export function plantCardScrollMax(cardMax: number, barHeight: number, padding: number, gap: number): number {
  return Math.max(0, Math.round(cardMax - barHeight - padding * 2 - gap));
}

/** Wait until the card's height stops changing, then reframe the map. */
export const PLANT_CARD_SETTLE_MS = 100;

/** Space between Collapse and Close so large text cannot push them together. */
export const SHEET_ACTION_GAP = 12;
