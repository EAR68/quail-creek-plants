import { describe, expect, it } from "vitest";

import { numericFilter } from "@/components/numericFilter";

describe("map style filters", () => {
  it("turns a null rank into 0 before a number comparison", () => {
    expect(numericFilter([">=", ["get", "rank"], 20])).toEqual([
      ">=",
      ["coalesce", ["get", "rank"], 0],
      20,
    ]);
    expect(
      numericFilter(["all", ["<=", ["get", "ref_length"], 6], ["==", ["get", "class"], "path"]]),
    ).toEqual([
      "all",
      ["<=", ["coalesce", ["get", "ref_length"], 0], 6],
      ["==", ["get", "class"], "path"],
    ]);
  });
});
