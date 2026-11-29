/**
 * A text-size change can arrive in the same chrome update as a resize.
 * The map has already fitted. Keep the camera center and zoom, and let the
 * caller recompute padding so pins clear the taller controls.
 * The first chrome update still fits, and an open card still frames the pin.
 */
export function chromeKeepsCamera(
  previous: { fontScale?: number; toolsTop?: number; controlsRight?: number } | null | undefined,
  next: { fontScale?: number; sheetHeight?: number; toolsTop?: number; controlsRight?: number } | null | undefined,
  fitted: boolean,
  selected: boolean,
  applied: boolean,
): boolean {
  if (!applied || !fitted || !previous || !next) return false;
  if (selected) return false;
  if ((Number(next.sheetHeight) || 0) > 0) return false;
  return Number(previous.fontScale || 1) !== Number(next.fontScale || 1);
}

export const chromeKeepsCameraSource = `function chromeKeepsCamera(previous, next, fitted, selected, applied) {
  if (!applied || !fitted || !previous || !next) return false;
  if (selected) return false;
  if ((Number(next.sheetHeight) || 0) > 0) return false;
  return Number(previous.fontScale || 1) !== Number(next.fontScale || 1);
}`;
