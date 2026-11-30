/**
 * OpenStreetMap credit, in pixels from the bottom of the map.
 * An open plant card covers that many pixels, so the credit sits just above it.
 */
/** Height of the OpenStreetMap credit bar (14px text, 24px row, or the 24px info button). */
export const FIELD_ATTRIBUTION_BAR = 24;

/** At 1.5x and above the long credit collapses into MapLibre's info button. */
export function attributionCompact(fontScale: number): boolean {
  const scale = Number(fontScale);
  return Number.isFinite(scale) && scale >= 1.5;
}

export function attributionBottom(sheetHeight: number, cover = 0): number {
  const sheet = Math.max(0, Math.round(Number(sheetHeight) || 0));
  const extra = Math.max(0, Math.round(Number(cover) || 0));
  return 8 + Math.max(sheet, extra);
}

export const placeAttributionSource = `function attributionBottom(sheetHeight) {
  var sheet = Math.max(0, Math.round(Number(sheetHeight) || 0));
  return 8 + sheet;
}
function placeAttribution(chrome) {
  var cover = Math.max(Number(chrome && chrome.sheetHeight) || 0, Number(chrome && chrome.movePanel) || 0, Number(chrome && chrome.fieldCover) || 0);
  var bottom = attributionBottom(cover) + "px";
  var nodes = document.querySelectorAll(".map-credit, .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-bottom-left");
  for (var i = 0; i < nodes.length; i += 1) {
    nodes[i].style.bottom = bottom;
    nodes[i].style.zIndex = "4";
  }
  // In a short strip (move mode at 2x) the zoom column reaches down to the (i)
  // button: put the button left of the column instead of over Zoom out (VC54-02).
  var corner = document.querySelector(".maplibregl-ctrl-bottom-right");
  var zoom = document.querySelector(".maplibregl-ctrl-top-right");
  if (!corner) return;
  corner.style.right = "";
  // The 48px (i) button hangs below its corner box: lift the box so the button
  // itself ends 8px above the cover, not under the move panel's top edge.
  var button = corner.querySelector(".maplibregl-ctrl-attrib-button");
  if (button && button.getBoundingClientRect) {
    var hang = Math.round(button.getBoundingClientRect().bottom - corner.getBoundingClientRect().bottom);
    if (hang > 0) corner.style.bottom = (attributionBottom(cover) + hang) + "px";
  }
  if (!zoom || !zoom.getBoundingClientRect) return;
  var a = corner.getBoundingClientRect();
  var z = zoom.getBoundingClientRect();
  if (!(z.width > 0) || !(a.width > 0)) return;
  var overlaps = a.left < z.right && z.left < a.right && a.top < z.bottom && z.top < a.bottom;
  if (!overlaps) return;
  var host = corner.parentElement ? corner.parentElement.getBoundingClientRect() : { right: window.innerWidth };
  corner.style.right = Math.max(0, Math.round(host.right - z.left + 4)) + "px";
}`;
