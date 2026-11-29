import { describe, expect, it } from "vitest";

import { centerButtonLineClamp, centerButtonLines } from "@/components/centerControl";

describe("Center on me", () => {
  it("stays on one line at the default font scale without ellipsizing", () => {
    expect(centerButtonLines(1)).toBe(1);
    expect(centerButtonLines(1.15)).toBe(1);
    expect(centerButtonLineClamp(1)).toBeUndefined();
  });

  it("wraps at large text and still does not ellipsize", () => {
    expect(centerButtonLines(2)).toBeGreaterThan(1);
    expect(centerButtonLineClamp(2)).toBeUndefined();
  });
});