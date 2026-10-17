import { describe, expect, it } from "vitest";

import { listBottomPad, mapChrome, mapPadding } from "@/components/safeInset";

describe("map safe area", () => {
  it("places the title and zoom controls below the status bar", () => {
    const chrome = mapChrome(40, 56);
    expect(chrome.statusBottom).toBe(40);
    expect(chrome.titleTop).toBe(52);
    expect(chrome.toolsTop).toBeGreaterThan(chrome.titleTop);
    expect(chrome.zoomTop).toBe(40 + 88 + 56);
  });

  it("insets the camera for the controls drawn over the map", () => {
    const chrome = mapChrome(40, 56);
    const pad = mapPadding(chrome);
    expect(pad.top).toBe(chrome.zoomTop + 96 + 24 + 8);
    expect(pad.top).toBeGreaterThan(chrome.titleTop + 56);
    expect(pad.left).toBeGreaterThan(160);
    expect(pad.right).toBe(chrome.rightInset + 48 + 24 + 8);
    expect(pad.bottom).toBeGreaterThanOrEqual(96);
  });

  it("pads a plant list past the tab bar and the bottom inset", () => {
    expect(listBottomPad(0)).toBe(72 + 12);
    expect(listBottomPad(28)).toBe(72 + 28);
  });
});
