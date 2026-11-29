import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FIELD_ATTRIBUTION_BAR } from "@/components/mapAttribution";
import { fieldZoomBox } from "@/components/mapZoom";
import { mapChrome, mapPadding } from "@/components/safeInset";

/**
 * VC47-05. Before: move mode padded left by the browse column (227) and right
 * by the zoom column (88), so the pin sat right of the strip's center.
 */
describe("field check camera padding (VC47-05)", () => {
  it("centers the move pin in the visible strip: no left or right padding", () => {
    const pad = mapPadding({ ...mapChrome(0), fieldCheck: 1, moveTop: 140, movePanel: 420, controlsRight: 227, rightInset: 0, zoomButton: 48 } as never);
    expect(pad).toEqual({ top: 140, bottom: 420, left: 0, right: 0 });
  });

  it("keeps move mode centered even when controlsRight is 0 (the old || fallback put 227 back)", () => {
    const pad = mapPadding({ ...mapChrome(0), moveTop: 100, movePanel: 300, controlsRight: 0 } as never);
    expect(pad.left).toBe(0);
    expect(pad.right).toBe(0);
  });

  it("centers Center on me and cluster taps between the button stack and the attribution bar", () => {
    const pad = mapPadding({ ...mapChrome(0), fieldCheck: 1, moveTop: 140, toolsTop: 260, fieldCover: 200, movePanel: 0, zoomTop: 140, zoomButton: 48 } as never);
    expect(pad).toEqual({ top: 260, bottom: 200 + 8 + FIELD_ATTRIBUTION_BAR + 8, left: 0, right: 0 });
  });

  it("still clears the field-check top bar when the stack is not measured yet", () => {
    const pad = mapPadding({ ...mapChrome(0), fieldCheck: 1, moveTop: 180, toolsTop: 0, fieldCover: 0, movePanel: 0 } as never);
    expect(pad.top).toBeGreaterThanOrEqual(188);
  });

  it("leaves the resident map padding as it was", () => {
    const pad = mapPadding(mapChrome(0));
    expect(pad.right).toBeGreaterThan(0);
    expect(pad.left).toBeGreaterThan(0);
  });
});

describe("field check zoom buttons (VC47-05)", () => {
  it("are 48dp each at any text size", () => {
    expect(fieldZoomBox()).toMatchObject({ size: 48, columnWidth: 48, columnHeight: 96 });
  });

  it("the map screen uses them in field check and tells the page it is field check", () => {
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("fieldCheck ? fieldZoomBox() : mapZoomButtonBox(fontScale, windowSize.width)");
    expect(screen).toContain("fieldCheck: fieldCheck ? 1 : 0");
  });

  it("the page hides the on-map pin label in move mode", () => {
    const page = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(page).toContain("if (moveModeOn()) show = false;");
    const setChrome = page.slice(page.indexOf("window.setChrome = function"), page.indexOf("window.setChrome = function") + 1200);
    expect(setChrome).toContain("neighborLabelsVisible(!selectedId)");
  });
});
