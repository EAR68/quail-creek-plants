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
/**
 * Plants closer than this are drawn as their own pins while one is selected,
 * so a cluster bubble is not painted on the highlighted pin.
 */
export const NEARBY_METERS = 80;
/**
 * Minimum map height kept free for the focused plant and its neighbors.
 * When the card is tall, the top inset shrinks to hold this room so the
 * camera stays at street zoom instead of sliding pins under the card.
 */
export const FRAME_ROOM = 170;
/**
 * Extra left inset while a card is open. The control column ends on the
 * padding edge, so a pin centered there sits in the Show list button.
 * This keeps the pin body, and a 22px center box, to the right of that column.
 */
export const COLUMN_CUSHION = 32;

export const mapPaddingSource = `function mapPadding(chrome) {
  var titleTop = Math.max(0, Math.round(Number(chrome.titleTop) || 0));
  var zoomTop = Math.max(0, Math.round(Number(chrome.zoomTop) || titleTop));
  var rightInset = Math.max(0, Math.round(Number(chrome.rightInset) || 0));
  var toolsTop = Math.max(0, Math.round(Number(chrome.toolsTop) || titleTop + 280));
  var sheetHeight = Math.max(0, Math.round(Number(chrome.sheetHeight) || 0));
  var pinRadius = ${PIN_RADIUS};
  var selectedPinRadius = ${SELECTED_PIN_RADIUS};
  var labelHeight = ${LABEL_HEIGHT};
  var cardMargin = ${CARD_MARGIN};
  var gap = 8;
  var zoomStack = 96;
  var belowControls = toolsTop + pinRadius + gap;
  var belowZoom = zoomTop + zoomStack + pinRadius + gap;
  var tabClearance = 72 + pinRadius + gap;
  var aboveCard = sheetHeight + selectedPinRadius + labelHeight + cardMargin;
  return {
    top: Math.max(belowControls, belowZoom, titleTop + 56 + pinRadius + gap),
    left: 216,
    right: rightInset + 48 + pinRadius + gap,
    bottom: sheetHeight > 0 ? Math.max(tabClearance, aboveCard) : tabClearance
  };
}`;

export function compilePageFunction<T>(source: string, name: string): T {
  const factory = new Function(`${source}\nreturn ${name};`) as () => T;
  return factory();
}
