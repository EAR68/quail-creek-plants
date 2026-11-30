import { FIELD_ATTRIBUTION_BAR } from "@/components/mapAttribution";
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
  var movePanel = Math.max(0, Math.round(Number(chrome.movePanel) || 0));
  var moveTop = Math.max(0, Math.round(Number(chrome.moveTop) || 0));
  var fontScale = Math.max(1, Number(chrome.fontScale) || 1);
  var pinRadius = ${PIN_RADIUS};
  var selectedPinRadius = ${SELECTED_PIN_RADIUS};
  var labelHeight = ${LABEL_HEIGHT} * fontScale;
  var gap = 8;
  var edge = ${CHIP_EDGE_MARGIN};
  var zoomWidth = Math.max(48, Math.round(Number(chrome.zoomButton) || 48));
  var zoomStack = zoomWidth * 2;
  var controlsRight = Math.max(0, Math.round(Number(chrome.controlsRight) || ${NORMAL_CONTROLS_RIGHT}));
  var textSize = ${LABEL_TEXT_SIZE} * fontScale;
  var drop = (1.35 * 24 - 7) * textSize / 24;
  var reach = Math.max(selectedPinRadius, Math.ceil(drop + labelHeight));
  var focused = sheetHeight > 0;
  var belowControls = toolsTop + (focused ? reach + edge : pinRadius + gap);
  var belowZoom = zoomTop + zoomStack + pinRadius + gap;
  var tabClearance = 72 + pinRadius + gap;
  var aboveCard = sheetHeight + reach + edge;
  if (movePanel > 0) {
    // Move mode: the pin sits at the true center of the strip between the
    // field-check bar and the move panel. The zoom column floats over the map
    // and does not shift the center (VC47-05).
    return { top: moveTop, left: 0, right: 0, bottom: movePanel };
  }
  if (Number(chrome.fieldCheck) > 0) {
    // Field check: Center on me and cluster taps land in the middle of the
    // visible map, below the button stack and above the credit bar.
    var fieldCover = Math.max(0, Math.round(Number(chrome.fieldCover) || 0));
    var stackBottom = Math.max(0, Math.round(Number(chrome.toolsTop) || 0));
    if (Number(chrome.fieldCard) > 0) {
      // VC53 item 1: a spot card is open. The spot centers between the stack
      // (toolsTop is its bottom + 8) and the card's top - 8, so the whole pin
      // shows with at least 8dp clear on every side. With the buttons hidden
      // (toolsTop 0) the bar's bottom + 8 is the top.
      return {
        top: Math.max(stackBottom, moveTop + gap),
        left: 0,
        right: 0,
        bottom: fieldCover + gap
      };
    }
    // VC51-02: clear the whole pin below the stack (Center on me, Show list,
    // Filters), not only its center.
    return {
      top: Math.max(stackBottom > 0 ? stackBottom + pinRadius + gap : 0, moveTop + gap),
      left: 0,
      right: 0,
      bottom: fieldCover + 8 + ${FIELD_ATTRIBUTION_BAR} + gap
    };
  }
  return {
    top: movePanel > 0 ? moveTop : Math.max(belowControls, belowZoom, titleTop + 56 + pinRadius + gap),
    left: controlsRight,
    right: rightInset + zoomWidth + pinRadius + gap,
    bottom: movePanel > 0 ? movePanel : (focused ? Math.max(tabClearance, aboveCard) : tabClearance)
  };
}`;

/**
 * Field check on a short screen (2x): the stack and the open card leave little
 * map. A proportional clamp pushed the pin up under Filters (VC51-02). Take the
 * room from below first: the credit gap, then half the pin behind the card's
 * edge, then the pin's clearance under the stack, and only then shrink both.
 * Needs clampMapPadding in scope.
 */
export const fieldClampPaddingSource = `function fieldClampPadding(pad, viewport, chrome) {
  var height = Math.max(0, Math.round(Number(viewport && viewport.height) || 0));
  var room = ${MIN_MAP_VIEW};
  var pinRadius = ${PIN_RADIUS};
  var stack = Math.max(0, Math.round(Number(chrome && chrome.toolsTop) || 0));
  var cover = Math.max(0, Math.round(Number(chrome && chrome.fieldCover) || 0));
  var top = Math.max(0, Number(pad && pad.top) || 0);
  var bottom = Math.max(0, Number(pad && pad.bottom) || 0);
  var left = Math.max(0, Number(pad && pad.left) || 0);
  var right = Math.max(0, Number(pad && pad.right) || 0);
  function over() { return top + bottom + room - height; }
  if (over() > 0) bottom = Math.max(Math.min(bottom, cover), bottom - over());
  if (over() > 0) bottom = Math.max(Math.min(bottom, Math.max(0, cover - pinRadius)), bottom - over());
  if (over() > 0) top = Math.max(Math.min(top, stack), top - over());
  if (over() > 0) return clampMapPadding({ top: top, left: left, right: right, bottom: bottom }, viewport, room);
  return { top: top, left: left, right: right, bottom: bottom };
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
/**
 * Padding that centers a selected pin in the open map.
 * The gap starts under the safe area and the In/Out control and ends at the
 * card. 24px stays clear on every side. Callers pass the measured zoom rect
 * and the measured card height; nothing here depends on a font-size mode.
 */
export const focusedGapPaddingSource = `function focusedGapPadding(chrome, viewport) {
  var margin = ${CHIP_EDGE_MARGIN};
  var room = ${MIN_MAP_VIEW};
  var zoomTop = chrome && chrome.zoomTop != null ? Number(chrome.zoomTop) : Number(chrome && chrome.titleTop) || 0;
  var zoomHeight = chrome && chrome.zoomHeight != null ? Number(chrome.zoomHeight) : 96;
  if (!(zoomHeight > 0)) zoomHeight = 96;
  var sheet = Math.max(0, Number(chrome && chrome.sheetHeight) || 0);
  var width = Math.max(0, Number(viewport && viewport.width) || 0);
  var height = Math.max(0, Number(viewport && viewport.height) || 0);
  var floorTop = Math.max(0, zoomTop) + Math.max(0, zoomHeight);
  var floorBottom = sheet;
  var top = floorTop + margin;
  var bottom = floorBottom + margin;
  var left = margin;
  var right = margin;
  if (width > 0 && left + right + room > width) {
    var spareX = Math.max(0, width - room);
    left = Math.floor(spareX / 2);
    right = spareX - left;
  }
  if (height > 0 && top + bottom + room > height) {
    var spareY = Math.max(0, height - room - floorTop - floorBottom);
    var extra = Math.max(0, Math.floor(spareY / 2));
    top = floorTop + extra;
    bottom = floorBottom + Math.max(0, spareY - extra);
  }
  return {
    top: Math.round(top),
    right: Math.round(right),
    bottom: Math.round(bottom),
    left: Math.round(left)
  };
}`;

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
export const focusedGapPadding = compilePageFunction<
  (
    chrome: {
      titleTop?: number;
      zoomTop?: number;
      zoomHeight?: number;
      sheetHeight?: number;
    },
    viewport: { width: number; height: number },
  ) => { top: number; left: number; right: number; bottom: number }
>(focusedGapPaddingSource, "focusedGapPadding");

export const clampMapPadding = compilePageFunction<
  (
    pad: { top: number; left: number; right: number; bottom: number },
    viewport: { width: number; height: number },
    minRoom: number,
  ) => { top: number; left: number; right: number; bottom: number }
>(clampMapPaddingSource, "clampMapPadding");

export const fieldClampPadding = compilePageFunction<
  (
    pad: { top: number; left: number; right: number; bottom: number },
    viewport: { width: number; height: number },
    chrome: { toolsTop?: number; fieldCover?: number },
  ) => { top: number; left: number; right: number; bottom: number }
>(`${clampMapPaddingSource}\n${fieldClampPaddingSource}`, "fieldClampPadding");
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

/**
 * MapLibre text-anchor for the focused name. "left" draws the chip to the
 * right of the pin, away from the control column when that side fits.
 */
export const selectedChipAnchorSource = `function selectedChipAnchor(pinX, pinY, chipWidth, chipHeight, width, height, controlsBottom, controlsRight, cardTop, margin) {
  var edge = margin == null ? ${CHIP_EDGE_MARGIN} : margin;
  var w = Math.max(0, Number(chipWidth) || 0);
  var h = Math.max(0, Number(chipHeight) || 0);
  var x = Number(pinX) || 0;
  var y = Number(pinY) || 0;
  var limit = Math.max(0, Number(width) || 0);
  var bottomLimit = cardTop == null ? Number(height) || 0 : Number(cardTop);
  var controlsY = Math.max(0, Number(controlsBottom) || 0);
  var controlsX = Math.max(0, Number(controlsRight) || 0);
  var gap = 8;
  function boxFor(anchor) {
    if (anchor === "left") return { left: x + gap, top: y - h / 2, right: x + gap + w, bottom: y + h / 2 };
    if (anchor === "right") return { left: x - gap - w, top: y - h / 2, right: x - gap, bottom: y + h / 2 };
    if (anchor === "top") return { left: x - w / 2, top: y + gap, right: x + w / 2, bottom: y + gap + h };
    return { left: x - w / 2, top: y - gap - h, right: x + w / 2, bottom: y - gap };
  }
  function overlaps(box, rect) {
    return box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
  }
  function inflate(rect) {
    return { left: rect.left - edge, top: rect.top - edge, right: rect.right + edge, bottom: rect.bottom + edge };
  }
  function fits(anchor) {
    var box = boxFor(anchor);
    if (box.left < edge || box.right > limit - edge) return false;
    if (box.top < edge || box.bottom > (Number(height) || 0) - edge) return false;
    if (overlaps(box, inflate({ left: 0, top: 0, right: controlsX, bottom: controlsY }))) return false;
    if (overlaps(box, inflate({ left: 0, top: bottomLimit, right: limit, bottom: Number(height) || 0 }))) return false;
    return true;
  }
  var order = ["left", "right", "top", "bottom"];
  for (var i = 0; i < order.length; i += 1) {
    if (fits(order[i])) return order[i];
  }
  return "left";
}`;

export const selectedChipAnchor = compilePageFunction<
  (
    pinX: number,
    pinY: number,
    chipWidth: number,
    chipHeight: number,
    width: number,
    height: number,
    controlsBottom: number,
    controlsRight: number,
    cardTop: number,
    margin?: number,
  ) => string
>(selectedChipAnchorSource, "selectedChipAnchor");

/**
 * Screen point for the focused pin. The name chip has to stay 24px clear of
 * the controls and the card. When it does not fit beside the centered pin,
 * the pin slides up or sideways so the chip can hang below it or to one side.
 */
export const focusedPinPlacementSource = `function focusedPinPlacement(pinX, pinY, chipWidth, chipHeight, textSize, width, height, controlsBottom, controlsRight, cardTop, margin, bounds, neighbors) {
  var edge = margin == null ? ${CHIP_EDGE_MARGIN} : margin;
  var w = Math.max(0, Number(chipWidth) || 0);
  var h = Math.max(0, Number(chipHeight) || 0);
  var size = Math.max(1, Number(textSize) || 16);
  var limitW = Math.max(0, Number(width) || 0);
  var limitH = Math.max(0, Number(height) || 0);
  var controlsY = Math.max(0, Number(controlsBottom) || 0);
  var controlsX = Math.max(0, Number(controlsRight) || 0);
  var card = cardTop == null ? limitH : Number(cardTop);
  var minX = edge;
  var maxX = Math.max(minX, limitW - edge);
  var minY = controlsY + edge;
  var maxY = Math.max(minY, card - edge);
  if (bounds) {
    if (bounds.minX != null) minX = Math.max(minX, Number(bounds.minX));
    if (bounds.maxX != null) maxX = Math.min(maxX, Number(bounds.maxX));
    if (bounds.minY != null) minY = Math.max(minY, Number(bounds.minY));
    if (bounds.maxY != null) maxY = Math.min(maxY, Number(bounds.maxY));
  }
  function boxFor(anchor, x, y) {
    var layoutEm = 24;
    var scale = size / layoutEm;
    var radial = 1.35 * layoutEm;
    var baseline = 7;
    var ox = 0;
    var oy = 0;
    if (anchor === "top") oy = radial - baseline;
    else if (anchor === "bottom") oy = -radial + baseline;
    else if (anchor === "left") ox = radial;
    else if (anchor === "right") ox = -radial;
    var ax = x + ox * scale;
    var ay = y + oy * scale;
    var left = ax;
    var top = ay;
    if (anchor === "top") { left = ax - w / 2; top = ay; }
    else if (anchor === "bottom") { left = ax - w / 2; top = ay - h; }
    else if (anchor === "left") { left = ax; top = ay - h / 2; }
    else { left = ax - w; top = ay - h / 2; }
    return { left: left, top: top, right: left + w, bottom: top + h };
  }
  function hitsNeighbor(box, x, y) {
    if (!neighbors || !neighbors.length) return false;
    var i;
    for (i = 0; i < neighbors.length; i += 1) {
      var n = neighbors[i];
      var nx = x + (Number(n.dx) || 0);
      var ny = y + (Number(n.dy) || 0);
      var nr = Number(n.r) || 24;
      if (Math.hypot(nx - x, ny - y) < nr + 36) return true;
      if (nx >= box.left - nr && nx <= box.right + nr && ny >= box.top - nr && ny <= box.bottom + nr) return true;
    }
    return false;
  }
  function fits(anchor, x, y) {
    if (!(maxX >= minX) || !(maxY >= minY)) return false;
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    var box = boxFor(anchor, x, y);
    if (box.left < edge || box.right > limitW - edge) return false;
    if (box.top < edge || box.bottom > card - edge) return false;
    var over = box.left < controlsX && box.right > edge && box.top < controlsY && box.bottom > 0;
    var tight = box.top < controlsY + edge && box.left < controlsX;
    return !over && !tight && !hitsNeighbor(box, x, y);
  }
  var order = ["left", "right", "top", "bottom"];
  var px = Number(pinX) || 0;
  var py = Number(pinY) || 0;
  var i;
  for (i = 0; i < order.length; i += 1) {
    if (fits(order[i], px, py)) return { x: px, y: py, anchor: order[i] };
  }
  var best = null;
  var bestScore = Infinity;
  var step = 8;
  var y;
  var x;
  var a;
  for (y = minY; y <= maxY; y += step) {
    for (x = minX; x <= maxX; x += step) {
      for (a = 0; a < order.length; a += 1) {
        if (!fits(order[a], x, y)) continue;
        var score = Math.abs(x - px) + Math.abs(y - py) + a;
        if (score < bestScore) {
          bestScore = score;
          best = { x: x, y: y, anchor: order[a] };
        }
      }
    }
  }
  return best;
}`;

export const focusedPinPlacement = compilePageFunction<
  (
    pinX: number,
    pinY: number,
    chipWidth: number,
    chipHeight: number,
    textSize: number,
    width: number,
    height: number,
    controlsBottom: number,
    controlsRight: number,
    cardTop: number,
    margin?: number,
    bounds?: { minX?: number; maxX?: number; minY?: number; maxY?: number } | null,
    neighbors?: { dx: number; dy: number; r?: number }[] | null,
  ) => { x: number; y: number; anchor: string } | null
>(focusedPinPlacementSource, "focusedPinPlacement");

export const neighborLabelAnchor = compilePageFunction<
  (x: number, width: number, labelWidth: number, margin?: number, leftBound?: number) => string
>(neighborLabelAnchorSource, "neighborLabelAnchor");

export const focusPadding = compilePageFunction<
  (
    pad: { top: number; left: number; right: number; bottom: number },
    viewport: { width: number; height: number },
  ) => { top: number; left: number; right: number; bottom: number }
>(focusPaddingSource, "focusPadding");

/**
 * A tap that hits more than one pin. Based on pin geometry only, never on
 * text scale: zoom in until the pins separate, and list them only when they
 * still overlap at the zoom ceiling or share the same coordinates.
 */
export const pinGroupTapSource = `function pinGroupTapPlan(points, view) {
  var list = (points || []).filter(function (p) { return p && isFinite(p.latitude) && isFinite(p.longitude); });
  if (list.length < 2) return { action: "select" };
  var lat = 0, lon = 0;
  list.forEach(function (p) { lat += Number(p.latitude); lon += Number(p.longitude); });
  lat /= list.length;
  lon /= list.length;
  var closest = Infinity;
  for (var i = 0; i < list.length; i += 1) {
    for (var j = i + 1; j < list.length; j += 1) {
      var dy = (list[i].latitude - list[j].latitude) * 111320;
      var dx = (list[i].longitude - list[j].longitude) * 111320 * Math.cos(lat * Math.PI / 180);
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d < closest) closest = d;
    }
  }
  var ceiling = Number(view && view.ceiling) || 19;
  var current = Number(view && view.zoom) || 0;
  if (!(closest > 0.05)) return { action: "list" };
  // Two pin circles stop touching at 2 x PIN_RADIUS pixels apart. MapLibre zoom uses 512px tiles.
  var need = Math.log(2 * ${PIN_RADIUS} * 78271.517 * Math.cos(lat * Math.PI / 180) / closest) / Math.LN2 + 0.15;
  if (need > ceiling) return { action: "list" };
  return { action: "zoom", zoom: Math.min(ceiling, Math.max(need, current + 1)), center: [lon, lat] };
}`;

export const pinGroupTapPlan = compilePageFunction<
  (points: { latitude: number; longitude: number }[], view: { zoom: number; ceiling: number }) =>
    | { action: "select" }
    | { action: "list" }
    | { action: "zoom"; zoom: number; center: [number, number] }
>(pinGroupTapSource, "pinGroupTapPlan");


/**
 * A connection that hangs (a silent drop) never answers or fails a tile
 * request. After this long with tiles still loading, the page says part of
 * the map didn't load and asks for the tiles again (VC49-05).
 */
export const TILE_STALL_MS = 10_000;
/**
 * MapLibre's source.reload() skips tiles that errored, and areTilesLoaded()
 * counts an errored tile as loaded. While tiles are errored after a hang, the
 * page drops them and asks again this often, without waiting for a pan (VC51-04).
 */
export const TILE_ERROR_RETRY_MS = 4_000;
/**
 * The style is in but the first tiles hang: draw the pins anyway after this
 * long, before the app's 8 s blank-map check reloads the page (VC49-05).
 */
export const STYLE_READY_GRACE_MS = 4_000;
