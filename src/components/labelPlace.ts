import { compilePageFunction, PIN_RADIUS } from "@/components/mapPageScript";

/**
 * Glyphs in Noto Sans Bold are about 0.48em wide. 0.62em made a two-line
 * Red Bird label look wider than the gap beside the pin, so it stayed hidden.
 */
export const LABEL_CHAR_EM = 0.48;

export type LabelRect = { left: number; top: number; right: number; bottom: number };

export type LabelBounds = {
  width: number;
  height: number;
  textSize: number;
  cardTop: number;
  rects?: LabelRect[];
};

export type PlacedLabel = {
  anchor: "left" | "right";
  maxWidth: number;
  radial: number;
  box: LabelRect;
};

/**
 * Screen box for a browse label. A pin whose center is off the screen, or
 * only half on it, uses the same interior side as a pin just inside that edge.
 */
export const labelPlaceSource = `function measureLabel(name, textSize, maxPx) {
  var words = String(name || "").split(/[^A-Za-z0-9()]+/).filter(Boolean);
  var charPx = textSize * ${LABEL_CHAR_EM};
  var lines = [];
  var current = "";
  var i;
  for (i = 0; i < words.length; i += 1) {
    var word = words[i];
    if (!current) {
      current = word;
      continue;
    }
    var together = (current.length + 1 + word.length) * charPx;
    if (together > maxPx) {
      lines.push(current);
      current = word;
    } else current = current + " " + word;
  }
  if (current) lines.push(current);
  if (!lines.length) lines.push("");
  var width = textSize;
  for (i = 0; i < lines.length; i += 1) width = Math.max(width, lines[i].length * charPx);
  return { w: width + 8, h: lines.length * textSize * 1.15 + 8 };
}
function placedBox(anchor, x, y, w, h, radialEm, textSize) {
  var scale = textSize / 24;
  var radial = radialEm * 24;
  var ax = x + (anchor === "left" ? radial : -radial) * scale;
  var ay = y;
  var left = anchor === "left" ? ax : ax - w;
  var top = ay - h / 2;
  return { left: left, top: top, right: left + w, bottom: top + h };
}
function boxHitsPin(box, px, py, radius) {
  var cx = Math.max(box.left, Math.min(px, box.right));
  var cy = Math.max(box.top, Math.min(py, box.bottom));
  var dx = px - cx;
  var dy = py - cy;
  return dx * dx + dy * dy < radius * radius;
}
function boxesOverlap(a, b, pad) {
  return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
}
function placeKey(anchor, maxWidth, radial) {
  return String(anchor || "") + "|" + String(Number(maxWidth)) + "|" + Number(radial).toFixed(2);
}
function labelAnchors(x, width) {
  var radius = ${PIN_RADIUS};
  if (x <= radius) return ["left", "right"];
  if (x >= width - radius) return ["right", "left"];
  return x > width * 0.5 ? ["right", "left"] : ["left", "right"];
}
function placeLabel(name, x, y, ownId, obstacles, bounds, taken, rejected) {
  var anchors = labelAnchors(x, bounds.width);
  var textSize = bounds.textSize;
  var radialEm = (${PIN_RADIUS} + 8) / textSize;
  var parts = String(name || "").split(/[^A-Za-z0-9()]+/).filter(Boolean);
  var charPx = textSize * ${LABEL_CHAR_EM};
  var longest = textSize * 2;
  var i;
  for (i = 0; i < parts.length; i += 1) longest = Math.max(longest, parts[i].length * charPx);
  var full = Math.max(longest, String(name || "").length * charPx);
  var widths = [Math.max(longest, full / 2), full];
  if (ownId && rejected && rejected.__all) return null;
  var w;
  for (w = 0; w < widths.length; w += 1) {
    var size = measureLabel(name, textSize, widths[w]);
    var lines = Math.max(1, Math.round((size.h - 8) / (textSize * 1.15)));
    if (lines > 2) continue;
    var maxWidth = Math.max(2, Math.round((widths[w] / textSize) * 10) / 10);
    var a;
    for (a = 0; a < anchors.length; a += 1) {
      var key = placeKey(anchors[a], maxWidth, radialEm);
      if (ownId && rejected && rejected[key]) continue;
      var box = placedBox(anchors[a], x, y, size.w, size.h, radialEm, textSize);
      if (box.left < 4 || box.right > bounds.width - 4 || box.top < 4 || box.bottom > bounds.height - 4) continue;
      if (bounds.cardTop > 0 && box.bottom > bounds.cardTop - 24) continue;
      var blocked = false;
      var rects = bounds.rects || [];
      for (i = 0; i < rects.length; i += 1) {
        var rect = rects[i];
        if (box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      var pins = obstacles || [];
      for (i = 0; i < pins.length; i += 1) {
        var pin = pins[i];
        if (pin.id === ownId) continue;
        if (boxHitsPin(box, pin.x, pin.y, pin.r)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      var laid = taken || [];
      for (i = 0; i < laid.length; i += 1) {
        if (boxesOverlap(box, laid[i], 4)) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      return { anchor: anchors[a], maxWidth: maxWidth, radial: radialEm, box: box };
    }
  }
  return null;
}`;

export const placeLabel = compilePageFunction<
  (
    name: string,
    x: number,
    y: number,
    ownId: string | null,
    obstacles: { id: string; x: number; y: number; r: number }[],
    bounds: LabelBounds,
    taken: LabelRect[],
    rejected: Record<string, unknown> | null,
  ) => PlacedLabel | null
>(labelPlaceSource, "placeLabel");

export const labelAnchors = compilePageFunction<(x: number, width: number) => ("left" | "right")[]>(
  labelPlaceSource,
  "labelAnchors",
);
