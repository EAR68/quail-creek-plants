/**
 * Android WebView layer for the map.
 * "hardware" caches the DOM, so plant pins stay on screen while the WebGL tiles drag.
 * "none" lets MapLibre's pin transforms repaint with the camera.
 * The pins themselves must move by transform. Writing left/top changes layout during
 * the touch, the map container scrolls, and Android cancels the drag.
 */
export const mapWebViewLayerType = "none";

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
