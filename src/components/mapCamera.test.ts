import { describe, expect, it } from "vitest";

import { chromeKeepsCamera } from "@/components/mapCamera";

describe("font scale camera", () => {
  it("keeps the camera when text size changes after the map has fitted", () => {
    const previous = { fontScale: 1, toolsTop: 132, controlsRight: 227 };
    const next = { fontScale: 1.5, toolsTop: 240, controlsRight: 300, sheetHeight: 0 };
    expect(chromeKeepsCamera(previous, next, true, false, true)).toBe(true);
  });

  it("still fits the first chrome update, and still frames an open card", () => {
    const previous = { fontScale: 1, toolsTop: 280 };
    const next = { fontScale: 1.5, toolsTop: 240, sheetHeight: 0 };
    expect(chromeKeepsCamera(previous, next, true, false, false)).toBe(false);
    expect(chromeKeepsCamera(previous, next, false, false, true)).toBe(false);
    expect(chromeKeepsCamera(previous, { ...next, sheetHeight: 386 }, true, false, true)).toBe(false);
    expect(chromeKeepsCamera(previous, next, true, true, true)).toBe(false);
  });

  it("does not treat a resize at the same text size as a camera hold", () => {
    expect(chromeKeepsCamera({ fontScale: 1, toolsTop: 132 }, { fontScale: 1, toolsTop: 140 }, true, false, true)).toBe(
      false,
    );
  });
});
