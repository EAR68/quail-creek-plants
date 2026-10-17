/**
 * MapLibre warns when a style filter compares a missing property with a number.
 * OpenFreeMap's liberty style does that for rank, admin_level, and ref_length.
 * A null property becomes 0, which fails those comparisons quietly.
 */
export function numericFilter(filter: unknown): unknown {
  function coalesceNumber(expr: unknown): unknown {
    if (typeof expr === "number") return expr;
    if (Array.isArray(expr) && expr[0] === "get") return ["coalesce", expr, 0];
    return visit(expr);
  }
  function visit(node: unknown): unknown {
    if (!Array.isArray(node)) return node;
    const op = node[0];
    const compares = op === "<" || op === "<=" || op === ">" || op === ">=";
    const equality = (op === "==" || op === "!=") && node.some((part) => typeof part === "number");
    if (typeof op === "string" && (compares || equality)) {
      return [op, coalesceNumber(node[1]), coalesceNumber(node[2])];
    }
    return node.map((part, index) => (index === 0 ? part : visit(part)));
  }
  return visit(filter);
}
