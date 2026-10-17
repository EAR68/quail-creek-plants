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

export const mapPaddingSource = `function mapPadding(chrome) {
  var titleTop = Math.max(0, Math.round(Number(chrome.titleTop) || 0));
  var zoomTop = Math.max(0, Math.round(Number(chrome.zoomTop) || titleTop));
  var rightInset = Math.max(0, Math.round(Number(chrome.rightInset) || 0));
  var toolsTop = Math.max(0, Math.round(Number(chrome.toolsTop) || titleTop + 280));
  var sheetHeight = Math.max(0, Math.round(Number(chrome.sheetHeight) || 0));
  var pinRadius = 24;
  var gap = 8;
  var zoomStack = 96;
  var belowControls = toolsTop + pinRadius + gap;
  var belowZoom = zoomTop + zoomStack + pinRadius + gap;
  return {
    top: Math.max(belowControls, belowZoom, titleTop + 56 + pinRadius + gap),
    left: 216,
    right: rightInset + 48 + pinRadius + gap,
    bottom: Math.max(72 + pinRadius + gap, sheetHeight + pinRadius + gap)
  };
}`;

export function compilePageFunction<T>(source: string, name: string): T {
  const factory = new Function(`${source}\nreturn ${name};`) as () => T;
  return factory();
}
