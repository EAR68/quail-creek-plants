import { describe, expect, it } from "vitest";

import { CHIP_EDGE_MARGIN, PIN_RADIUS } from "@/components/mapPageScript";
import { focusReach } from "@/components/plantCard";
import { androidZoomShift, listBottomPad, mapChrome, mapControlRects, mapPadding } from "@/components/safeInset";
import { NORMAL_CONTROLS_RIGHT } from "@/components/toolRow";

describe("map safe area", () => {
  it("places the title and zoom controls below the status bar", () => {
    const chrome = mapChrome(40, 56);
    expect(chrome.statusBottom).toBe(40);
    expect(chrome.titleTop).toBe(52);
    expect(chrome.zoomTop).toBe(52 + 56);
    expect(chrome.toolsTop).toBeGreaterThan(chrome.zoomTop + 96);
  });

  it("insets the camera for the controls drawn over the map", () => {
    const chrome = mapChrome(40, 56);
    const pad = mapPadding(chrome);
    expect(pad.top).toBe(chrome.toolsTop + PIN_RADIUS + 8);
    expect(pad.top).toBeGreaterThan(chrome.zoomTop + 96);
    expect(pad.left).toBe(NORMAL_CONTROLS_RIGHT);
    expect(pad.right).toBe(chrome.rightInset + 48 + PIN_RADIUS + 8);
    expect(pad.bottom).toBe(72 + PIN_RADIUS + 8);
  });

  it("keeps pins above the open plant card", () => {
    const chrome = mapChrome(40, 56);
    const closed = mapPadding(chrome);
    const open = mapPadding({ ...chrome, sheetHeight: 220 });
    const taller = mapPadding({ ...chrome, sheetHeight: 280 });
    expect(open.bottom).toBe(220 + focusReach(1) + CHIP_EDGE_MARGIN);
    expect(taller.bottom - open.bottom).toBe(60);
    expect(open.bottom).toBeGreaterThan(closed.bottom);
    expect(closed.bottom).toBe(72 + PIN_RADIUS + 8);
    expect(open.top).toBe(chrome.toolsTop + focusReach(1) + CHIP_EDGE_MARGIN);
    expect(open.top).toBeGreaterThan(closed.top);
  });

  it("covers Center on me with the camera padding", () => {
    const chrome = mapChrome(0);
    const rects = mapControlRects(chrome, { width: 390, height: 844 });
    const center = rects.find((rect) => rect.name === "center");
    const list = rects.find((rect) => rect.name === "list");
    const filters = rects.find((rect) => rect.name === "filters");
    const pad = mapPadding(chrome);
    expect(center).toBeDefined();
    expect(list).toBeDefined();
    expect(filters).toBeDefined();
    if (!center || !list || !filters) return;
    expect(center.right).toBeLessThanOrEqual(pad.left);
    expect(center.bottom).toBeLessThanOrEqual(pad.top);
    expect(filters.top).toBe(list.top);
    expect(filters.left).toBeGreaterThanOrEqual(list.right);
    expect(list.bottom).toBeLessThanOrEqual(pad.top);
    expect(filters.bottom).toBeLessThanOrEqual(pad.top);
    expect(filters.right).toBeLessThanOrEqual(pad.left);
  });

  it("shifts In/Out down only in Expo Go and dev builds", () => {
    expect(androidZoomShift({ platform: "android", dev: true, executionEnvironment: "bare" })).toBe(56);
    expect(androidZoomShift({ platform: "android", dev: false, executionEnvironment: "storeClient" })).toBe(56);
    expect(androidZoomShift({ platform: "android", dev: false, executionEnvironment: "standalone" })).toBe(0);
    expect(androidZoomShift({ platform: "ios", dev: true, executionEnvironment: "storeClient" })).toBe(0);
  });

  it("pads a plant list past the tab bar and the bottom inset", () => {
    expect(listBottomPad(0)).toBe(72 + 12);
    expect(listBottomPad(28)).toBe(72 + 28);
  });
});
