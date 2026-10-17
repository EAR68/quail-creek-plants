/**
 * Android WebView layer for the map.
 * Pins are drawn in the WebGL canvas, so a hardware layer keeps panning smooth
 * and the pins move with the tiles. Writing DOM left/top during a touch still
 * makes the container scroll and cancels the drag, so that path stays unused.
 */
export const mapWebViewLayerType = "hardware";

/**
 * Screen position of a plant pin for the current camera.
 * `projectedX/Y` is the lat/lon projected into map pixels.
 * The offset is a constant pixel nudge that separates overlapping pins;
 * a pan or zoom changes the projected point, and the pin must move by that same delta.
 */
export function markerScreenPoint(
  projectedX: number,
  projectedY: number,
  offsetX = 0,
  offsetY = 0,
): { x: number; y: number } {
  return {
    x: projectedX + offsetX,
    y: projectedY + offsetY,
  };
}
