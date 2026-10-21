import { describe, expect, it } from "vitest";

import { chromeKeepsCamera } from "@/components/mapCamera";
import { buildMapHtml } from "@/components/mapHtml";
import { mapPadding } from "@/components/safeInset";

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

  it("R4-01 keeps the camera and recomputes padding after text size and a resize", () => {
    const stale = mapPadding({
      titleTop: 12,
      zoomTop: 12,
      rightInset: 8,
      toolsTop: 132,
      controlsRight: 227,
      fontScale: 1,
      sheetHeight: 0,
    });
    expect(stale).toEqual({ top: 164, left: 227, right: 88, bottom: 104 });

    const fresh = mapPadding({
      titleTop: 12,
      zoomTop: 12,
      rightInset: 8,
      toolsTop: 300,
      controlsRight: 227,
      fontScale: 2,
      sheetHeight: 0,
    });
    expect(fresh.top).toBe(332);
    expect(
      chromeKeepsCamera(
        { fontScale: 1, toolsTop: 132, controlsRight: 227 },
        { fontScale: 2, toolsTop: 300, controlsRight: 227, sheetHeight: 0 },
        true,
        false,
        true,
      ),
    ).toBe(true);

    const html = buildMapHtml([
      {
        id: "ocotillo",
        name: "Ocotillo",
        number: 1,
        latitude: 31.89,
        longitude: -110.94,
        color: "#23402C",
      },
    ]);
    const start = html.indexOf("if (chromeKeepsCamera(previousChrome");
    const end = html.indexOf("window.__chromeApplied = true");
    const held = html.slice(start, end);
    expect(held).toContain("cameraPadding()");
    expect(held).not.toContain("fitCamera(");
    expect(held).not.toContain("easeCamera(");
  });
});
