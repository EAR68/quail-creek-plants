import { describe, expect, it } from "vitest";

import { SEARCH_PLACEHOLDER, searchPlaceholderLayout } from "@/data/searchField";

describe("search placeholder", () => {
  it("shows the full prompt at 360dp without clipping it to one line", () => {
    const layout = searchPlaceholderLayout(360, 1);
    expect(SEARCH_PLACEHOLDER).toBe("Search names, or try purple or hummingbirds");
    expect(layout.text).toBe(SEARCH_PLACEHOLDER);
    expect(layout.lines.join(" ")).toBe(SEARCH_PLACEHOLDER);
    expect(layout.shortened).toBe(false);
    expect(layout.fits).toBe(true);
    expect(layout.lineCount).toBeGreaterThan(1);
    expect(layout.innerWidth).toBeLessThan(361.15);
    expect(layout.fieldHeight).toBeGreaterThanOrEqual(layout.lineCount * layout.lineHeight);
    expect(layout.fontSize).toBe(18);
  });

  it("wraps or shortens at 200% text and still fits", () => {
    const layout = searchPlaceholderLayout(360, 2);
    expect(layout.fits).toBe(true);
    expect(layout.fontSize).toBe(36);
    expect(layout.fieldHeight).toBeGreaterThanOrEqual(layout.lineCount * layout.lineHeight);
    if (layout.shortened) {
      expect(layout.text.length).toBeGreaterThan(0);
      expect(layout.text.length).toBeLessThan(SEARCH_PLACEHOLDER.length);
    } else {
      expect(layout.text).toBe(SEARCH_PLACEHOLDER);
      expect(layout.lines.join(" ")).toBe(SEARCH_PLACEHOLDER);
    }
    expect(layout.lineCount).toBeGreaterThan(1);
  });
});
