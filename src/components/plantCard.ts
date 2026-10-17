/** The open plant card stays at most half the map, so large text cannot cover the garden. */
export function plantCardMaxHeight(availableHeight: number): number {
  const available = Math.max(0, Math.round(Number(availableHeight) || 0));
  return Math.round(available * 0.5);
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
