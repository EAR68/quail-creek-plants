import { describe, expect, it } from "vitest";

import { centerButtonLines } from "@/components/centerControl";

describe("Center on me", () => {
  it("stays on one line at the default font scale", () => {
    expect(centerButtonLines(1)).toBe(1);
    expect(centerButtonLines(1.15)).toBe(1);
  });

  it("may wrap when the font scale is large", () => {
    expect(centerButtonLines(1.3)).toBe(2);
    expect(centerButtonLines(2)).toBe(2);
  });
});