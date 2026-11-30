import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FIELD_ATTRIBUTION_BAR } from "@/components/mapAttribution";
import { fieldZoomBox } from "@/components/mapZoom";
import { MIN_MAP_VIEW, PIN_RADIUS, clampMapPadding, fieldClampPadding } from "@/components/mapPageScript";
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
    // VC51-02: the whole pin clears the stack, not just its center.
    expect(pad).toEqual({ top: 260 + PIN_RADIUS + 8, bottom: 200 + 8 + FIELD_ATTRIBUTION_BAR + 8, left: 0, right: 0 });
  });

  it("VC51-02: at 2x on a short screen the re-centred spot stays below Filters (tight room is taken from the credit gap first)", () => {
    // QA's 2x shape (ui05/ui11): stack bottom 327 (+8), card 355, map 731 tall.
    const chrome = { ...mapChrome(0), fieldCheck: 1, moveTop: 100, toolsTop: 335, fieldCover: 355, movePanel: 0, zoomTop: 140, zoomButton: 48, fontScale: 2 };
    const viewport = { width: 412, height: 731 };
    const pad = fieldClampPadding(mapPadding(chrome as never), viewport, chrome);
    const centerY = pad.top + (viewport.height - pad.top - pad.bottom) / 2;
    expect(centerY - PIN_RADIUS).toBeGreaterThanOrEqual(335);
    expect(centerY).toBeLessThanOrEqual(viewport.height - 355);
    expect(pad.top + pad.bottom).toBeLessThanOrEqual(viewport.height - MIN_MAP_VIEW);
    // The old proportional clamp put the pin under the stack.
    const old = clampMapPadding({ top: 335, bottom: 389, left: 0, right: 0 }, viewport, MIN_MAP_VIEW);
    expect(old.top + (viewport.height - old.top - old.bottom) / 2 - PIN_RADIUS).toBeLessThan(335);
  });

  it("VC51-02: with room to spare the field padding is left alone", () => {
    const chrome = { ...mapChrome(0), fieldCheck: 1, moveTop: 100, toolsTop: 260, fieldCover: 200, movePanel: 0 };
    const pad = mapPadding(chrome as never);
    expect(fieldClampPadding(pad, { width: 412, height: 915 }, chrome)).toEqual(pad);
  });

  it("VC51-02: the page uses the field clamp in Field check and keeps the credits collapsed there at 1x", () => {
    const page = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(page).toContain("fieldClampPadding(pad, viewport, chrome)");
    expect(page).toContain("if (full < 1.5 && attribs[0] && !(Number(chrome.fieldCheck) > 0))");
  });

  it("still clears the field-check top bar when the stack is not measured yet", () => {
    const pad = mapPadding({ ...mapChrome(0), fieldCheck: 1, moveTop: 180, toolsTop: 0, fieldCover: 0, movePanel: 0 } as never);
    expect(pad.top).toBeGreaterThanOrEqual(188);
  });

  it("VC53 item 1: with a spot card open the padding is the stack + 8 on top and the card + 8 below, so the spot shows whole with 8dp clear (u01)", () => {
    // 2x: stack bottom 222 (toolsTop = 230), card capped at 365 on a 731 screen.
    const chrome = { ...mapChrome(0), fieldCheck: 1, fieldCard: 1, moveTop: 100, toolsTop: 230, fieldCover: 365, movePanel: 0, zoomTop: 100, zoomButton: 48, fontScale: 2 };
    const viewport = { width: 411, height: 731 };
    const pad = fieldClampPadding(mapPadding(chrome as never), viewport, chrome);
    expect(pad).toEqual({ top: 230, bottom: 373, left: 0, right: 0 });
    const centerY = pad.top + (viewport.height - pad.top - pad.bottom) / 2;
    expect(centerY - PIN_RADIUS).toBeGreaterThanOrEqual(222 + 8);
    expect(centerY + PIN_RADIUS).toBeLessThanOrEqual(viewport.height - 365 - 8);
  });

  it("VC53 item 1: with the map buttons hidden the top padding is the bar + 8", () => {
    const pad = mapPadding({ ...mapChrome(0), fieldCheck: 1, fieldCard: 1, moveTop: 100, toolsTop: 0, fieldCover: 365, movePanel: 0 } as never);
    expect(pad.top).toBe(108);
    expect(pad.bottom).toBe(373);
  });

  it("VC53 item 1: the page re-pads when the card opens or the stack changes", () => {
    const page = readFileSync("src/components/mapHtml.ts", "utf8");
    expect(page).toContain("(previousStack !== nextStack || previousCard !== nextCard)");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("fieldCard: fieldCardOpen ? 1 : 0");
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
