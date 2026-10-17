import { NORMAL_CONTROLS_RIGHT } from "@/components/toolRow";

/**
 * JavaScript that runs inside the map WebView.
 * Hermes replaces Function.prototype.toString() with `function name() { [bytecode] }`,
 * so these have to be plain strings. The page and the unit tests both use this text.
 */

export const numericFilterSource = `function numericFilter(filter) {
  function coalesceNumber(expr) {
    if (typeof expr === "number") return expr;
    if (Array.isArray(expr) && expr[0] === "get") return ["coalesce", expr, 0];
    return visit(expr);
  }
  function visit(node) {
    if (!Array.isArray(node)) return node;
    var op = node[0];
    var compares = op === "<" || op === "<=" || op === ">" || op === ">=";
    var equality = (op === "==" || op === "!=") && node.some(function (part) { return typeof part === "number"; });
    if (typeof op === "string" && (compares || equality)) {
      return [op, coalesceNumber(node[1]), coalesceNumber(node[2])];
    }
    return node.map(function (part, index) { return index === 0 ? part : visit(part); });
  }
  return visit(filter);
}`;

/** Unselected pin circle, and the cluster bubble, in screen pixels. */
export const PIN_RADIUS = 24;
/** Highlight ring drawn for the focused plant. */
export const SELECTED_PIN_RADIUS = 36;
export const LABEL_TEXT_SIZE = 16;
export const LABEL_LINE_HEIGHT = 1.15;
/** Longest names wrap to three lines at the label's max width. */
export const LABEL_LINE_COUNT = 3;
export const LABEL_HALO = 4;
export const LABEL_HEIGHT = Math.ceil(LABEL_TEXT_SIZE * LABEL_LINE_HEIGHT * LABEL_LINE_COUNT + LABEL_HALO);
/** Gap between the label and the plant card. */
export const CARD_MARGIN = 16;
/** Selected name chip stays this far from the screen edge and from controls. */
export const CHIP_EDGE_MARGIN = 24;
/**
 * How far the selected name chip reaches from the pin center when it sits
 * beside the pin: the radial offset, a full 9em line, and the chip padding.
 */
export const SELECTED_CHIP_REACH = Math.ceil(1.35 * 24 + LABEL_TEXT_SIZE * 9 + 20);
/**
 * Half of the widest label. The name is centered on the pin, so the camera
 * has to keep the pin this far from the control column.
 */
export const LABEL_OVERHANG = (LABEL_TEXT_SIZE * 9) / 2;
/**
 * Smallest map width and height left after padding. Fit requests that leave
 * less than this warn and then do nothing.
 */
export const MIN_MAP_VIEW = 8;

export const mapPaddingSource = `function mapPadding(chrome) {
  var titleTop = Math.max(0, Math.round(Number(chrome.titleTop) || 0));
  var zoomTop = Math.max(0, Math.round(Number(chrome.zoomTop) || titleTop));
  var rightInset = Math.max(0, Math.round(Number(chrome.rightInset) || 0));
  var toolsTop = Math.max(0, Math.round(Number(chrome.toolsTop) || titleTop + 280));
  var sheetHeight = Math.max(0, Math.round(Number(chrome.sheetHeight) || 0));
  var fontScale = Math.max(1, Number(chrome.fontScale) || 1);
  var pinRadius = ${PIN_RADIUS};
  var selectedPinRadius = ${SELECTED_PIN_RADIUS};
  var labelHeight = ${LABEL_HEIGHT} * fontScale;
  var gap = 8;
  var edge = ${CHIP_EDGE_MARGIN};
  var zoomStack = 96;
  var controlsRight = Math.max(0, Math.round(Number(chrome.controlsRight) || ${NORMAL_CONTROLS_RIGHT}));
  var textSize = ${LABEL_TEXT_SIZE} * fontScale;
  var drop = (1.35 * 24 - 7) * textSize / 24;
  var reach = Math.max(selectedPinRadius, Math.ceil(drop + labelHeight));
  var focused = sheetHeight > 0;
  var belowControls = toolsTop + (focused ? reach + edge : pinRadius + gap);
  var belowZoom = zoomTop + zoomStack + pinRadius + gap;
  var tabClearance = 72 + pinRadius + gap;
  var aboveCard = sheetHeight + reach + edge;
  return {
    top: Math.max(belowControls, belowZoom, titleTop + 56 + pinRadius + gap),
    left: controlsRight,
    right: rightInset + 48 + pinRadius + gap,
    bottom: focused ? Math.max(tabClearance, aboveCard) : tabClearance
  };
}`;

/**
 * Meters that still overlap the highlight at a zoom, and the zoom that puts
 * `meters` just outside the highlight. MapLibre's zoom uses 512px tiles.
 */
export const separationSource = `function overlapMeters(zoom, latitude) {
  var overlapPx = ${SELECTED_PIN_RADIUS + PIN_RADIUS};
  var lat = Number(latitude) || 0;
  var metersPerPixel = 156543.03392 * Math.cos(lat * Math.PI / 180) / Math.pow(2, Number(zoom) + 1);
  return overlapPx * metersPerPixel;
}
function zoomToSeparate(meters, latitude) {
  var overlapPx = ${SELECTED_PIN_RADIUS + PIN_RADIUS};
  var lat = Number(latitude) || 0;
  var distance = Math.max(0.01, Number(meters) || 0);
  var ratio = overlapPx * 156543.03392 * Math.cos(lat * Math.PI / 180) / distance;
  if (!(ratio > 0)) return 0;
  return Math.log(ratio) / Math.LN2 - 1;
}`;

/** Shrinks each axis together so the padding always leaves minRoom of map. */
export const clampMapPaddingSource = `function clampMapPadding(pad, viewport, minRoom) {
  var width = Math.max(0, Math.round(Number(viewport && viewport.width) || 0));
  var height = Math.max(0, Math.round(Number(viewport && viewport.height) || 0));
  var room = Math.max(0, Math.round(Number(minRoom) || 0));
  var top = Math.max(0, Number(pad && pad.top) || 0);
  var right = Math.max(0, Number(pad && pad.right) || 0);
  var bottom = Math.max(0, Number(pad && pad.bottom) || 0);
  var left = Math.max(0, Number(pad && pad.left) || 0);
  function fitAxis(a, b, limit) {
    var maxSum = Math.max(0, limit - room);
    var sum = a + b;
    if (!(sum > maxSum) || !(sum > 0)) return [a, b];
    var scale = maxSum / sum;
    var nextA = Math.round(a * scale);
    var nextB = Math.round(b * scale);
    if (nextA + nextB > maxSum && nextA + nextB > 0) {
      var fix = maxSum / (nextA + nextB);
      nextA = Math.floor(nextA * fix);
      nextB = Math.floor(nextB * fix);
    }
    return [nextA, nextB];
  }
  var vertical = fitAxis(top, bottom, height);
  var horizontal = fitAxis(left, right, width);
  return { top: vertical[0], left: horizontal[0], right: horizontal[1], bottom: vertical[1] };
}`;

/**
 * Focused camera padding. The pin stays to the right of the controls, and
 * 24px from the right edge. The name chip hangs to the left of the pin,
 * into the open map below the buttons.
 */
export const focusPaddingSource = `${clampMapPaddingSource}
function focusPadding(pad, viewport) {
  var margin = ${CHIP_EDGE_MARGIN};
  var pinClear = ${SELECTED_PIN_RADIUS};
  var room = ${MIN_MAP_VIEW};
  var baseLeft = Math.max(0, Number(pad && pad.left) || 0);
  var baseRight = Math.max(0, Number(pad && pad.right) || 0);
  return clampMapPadding({
    top: pad && pad.top,
    right: Math.max(baseRight, margin + pinClear),
    bottom: pad && pad.bottom,
    left: Math.max(baseLeft, margin)
  }, viewport, room);
}`;

export function compilePageFunction<T>(source: string, name: string): T {
  const factory = new Function(`${source}\nreturn ${name};`) as () => T;
  return factory();
}

export const overlapMeters = compilePageFunction<(zoom: number, latitude: number) => number>(
  separationSource,
  "overlapMeters",
);
export const zoomToSeparate = compilePageFunction<(meters: number, latitude: number) => number>(
  separationSource,
  "zoomToSeparate",
);
export const clampMapPadding = compilePageFunction<
  (
    pad: { top: number; left: number; right: number; bottom: number },
    viewport: { width: number; height: number },
    minRoom: number,
  ) => { top: number; left: number; right: number; bottom: number }
>(clampMapPaddingSource, "clampMapPadding");
/** A cluster that would show on screen has to sit fully inside the padded map. */
export const clusterInViewSource = `function clusterFullyInView(x, y, radius, size, pad) {
  var r = Math.max(0, Number(radius) || 0);
  var width = Number(size && size.width) || 0;
  var height = Number(size && size.height) || 0;
  var left = Number(pad && pad.left) || 0;
  var right = Number(pad && pad.right) || 0;
  var top = Number(pad && pad.top) || 0;
  var bottom = Number(pad && pad.bottom) || 0;
  var near = x > -r && x < width + r && y > -r && y < height + r;
  if (!near) return true;
  return x - r >= left && x + r <= width - right && y - r >= top && y + r <= height - bottom;
}`;

/** One hidden neighbor is its own pin. Two or more stay a count badge. */
export const closeNeighborSource = `function closeNeighborPlan(count) {
  var n = Number(count) || 0;
  if (n <= 0) return "none";
  if (n === 1) return "offset-pin";
  return "badge";
}
function plantCountPhrase(count) {
  var n = Math.max(0, Math.round(Number(count) || 0));
  return n === 1 ? "1 plant" : n + " plants";
}`;

export const clusterFullyInView = compilePageFunction<
  (
    x: number,
    y: number,
    radius: number,
    size: { width: number; height: number },
    pad: { top: number; left: number; right: number; bottom: number },
  ) => boolean
>(clusterInViewSource, "clusterFullyInView");

export const closeNeighborPlan = compilePageFunction<(count: number) => "none" | "offset-pin" | "badge">(
  closeNeighborSource,
  "closeNeighborPlan",
);

export const plantCountPhrase = compilePageFunction<(count: number) => string>(
  closeNeighborSource,
  "plantCountPhrase",
);

/**
 * Neighbor names are centered under the pin. Near a screen edge that box is
 * clipped, so the label hangs inward instead.
 */
export const neighborLabelAnchorSource = `function neighborLabelAnchor(x, width, labelWidth, margin, leftBound) {
  var edge = margin == null ? ${CHIP_EDGE_MARGIN} : margin;
  var left = leftBound == null ? edge : leftBound;
  var w = Math.max(0, Number(labelWidth) || 0);
  var limit = Math.max(0, Number(width) || 0);
  var center = Number(x) || 0;
  if (center + w / 2 > limit - edge) return "right";
  if (center - w / 2 < left) return "left";
  return "top";
}`;

export const neighborLabelAnchor = compilePageFunction<
  (x: number, width: number, labelWidth: number, margin?: number, leftBound?: number) => string
>(neighborLabelAnchorSource, "neighborLabelAnchor");

export const focusPadding = compilePageFunction<
  (
    pad: { top: number; left: number; right: number; bottom: number },
    viewport: { width: number; height: number },
  ) => { top: number; left: number; right: number; bottom: number }
>(focusPaddingSource, "focusPadding");
