import { compilePageFunction, numericFilterSource } from "@/components/mapPageScript";

/**
 * MapLibre warns when a style filter compares a missing property with a number.
 * OpenFreeMap's liberty style does that for rank, admin_level, and ref_length.
 * A null property becomes 0, which fails those comparisons quietly.
 * The WebView runs numericFilterSource. This is that same function.
 */
export const numericFilter = compilePageFunction<(filter: unknown) => unknown>(
  numericFilterSource,
  "numericFilter",
);
