import { describe, expect, it } from "vitest";

import { CHIP_EDGE_MARGIN, MIN_MAP_VIEW, focusedGapPadding } from "@/components/mapPageScript";
import { focusReach, focusedMapLayout, plantCardFit, plantCardMaxHeight, plantCardScrollMax } from "@/components/plantCard";
import { mapChrome, mapPadding } from "@/components/safeInset";
import { controlStackBottom } from "@/components/toolRow";

describe("plant card", () => {
  it("caps the open plant card at 50% of the map at every text size", () => {
    const available = 844;
    const cap = plantCardMaxHeight(available);
    expect(cap).toBe(422);
    expect(cap).toBe(Math.round(available * 0.5));
    expect(plantCardMaxHeight(available, { fontScale: 2 })).toBe(cap);
    expect(plantCardMaxHeight(600)).toBe(300);
    expect(plantCardMaxHeight(780)).toBe(390);
    const mapAt390x600 = 528;
    expect(plantCardMaxHeight(mapAt390x600)).toBe(264);
    expect(mapAt390x600 - plantCardMaxHeight(mapAt390x600)).toBe(264);
    const pad = mapPadding({ ...mapChrome(0), sheetHeight: cap });
    expect(pad.bottom).toBe(cap + focusReach(1) + CHIP_EDGE_MARGIN);
  });

  it("uses the measured card height, and a taller wrapped header, for the bottom inset", () => {
    const chrome = mapChrome(0);
    const assumedHeader = 48;
    const wrappedHeader = 96;
    const body = 200;
    const shortCard = body + assumedHeader;
    const tallCard = body + wrappedHeader;
    const atLargeText = mapPadding({ ...chrome, sheetHeight: tallCard, fontScale: 2 });
    const assumed = mapPadding({ ...chrome, sheetHeight: shortCard, fontScale: 2 });
    expect(atLargeText.bottom - assumed.bottom).toBe(wrappedHeader - assumedHeader);
    expect(atLargeText.bottom).toBe(tallCard + focusReach(2) + CHIP_EDGE_MARGIN);
  });

  it("centers the pin in the gap above a 50% card at every text size", () => {
    const viewports = [
      { width: 390, height: 600 },
      { width: 390, height: 844 },
      { width: 360, height: 780 },
      { width: 844, height: 390 },
    ];
    for (const scale of [1, 1.5, 2]) {
      for (const viewport of viewports) {
        const fit = plantCardFit(viewport.height, { fontScale: scale, viewportWidth: viewport.width });
        expect(fit.sheetHeight).toBe(Math.round(viewport.height * 0.5));
        const zoomTop = 12;
        const zoomHeight = 96;
        const pad = focusedGapPadding(
          { zoomTop, zoomHeight, sheetHeight: fit.sheetHeight },
          viewport,
        );
        const pinY = pad.top + (viewport.height - pad.top - pad.bottom) / 2;
        const pinX = pad.left + (viewport.width - pad.left - pad.right) / 2;
        expect(pad.top + pad.bottom + MIN_MAP_VIEW).toBeLessThanOrEqual(viewport.height);
        expect(pinY).toBeGreaterThanOrEqual(zoomTop + zoomHeight);
        expect(pinY).toBeLessThanOrEqual(viewport.height - fit.sheetHeight);
        expect(pinX).toBeGreaterThanOrEqual(CHIP_EDGE_MARGIN);
        expect(pinX).toBeLessThanOrEqual(viewport.width - CHIP_EDGE_MARGIN);
        const again = focusedGapPadding(
          { zoomTop, zoomHeight, sheetHeight: fit.sheetHeight },
          viewport,
        );
        expect(again).toEqual(pad);
      }
    }
  });

  it("keeps the stacked toolbar at large text instead of squeezing the labels", () => {
    const short = focusedMapLayout(390, 600, 2);
    const phone = focusedMapLayout(360, 780, 2);
    expect(short.compact).toBe(false);
    expect(phone.compact).toBe(false);
    expect(short.controlsBottom).toBe(controlStackBottom(390, 2));
    expect(phone.controlsBottom).toBe(controlStackBottom(360, 2));
    expect(short.sheetHeight).toBe(Math.round(600 * 0.5));
    expect(phone.sheetHeight).toBe(Math.round(780 * 0.5));
    expect(short.header.stacked).toBe(true);
    expect(phone.header.stacked).toBe(true);
    expect(short.header.thumbBelowName).toBe(true);
    expect(short.header.rowMinHeight).toBe(48);
    expect(focusedMapLayout(390, 844, 1).header.stacked).toBe(false);
    expect(focusedMapLayout(360, 780, 1).header.thumbBelowName).toBe(false);
  });

  it("keeps the collapse bar outside the scrolling card body", () => {
    const cap = plantCardMaxHeight(800);
    const bar = 48;
    const padding = 12;
    const gap = 8;
    const scroll = plantCardScrollMax(cap, bar, padding, gap);
    expect(scroll).toBeGreaterThan(0);
    expect(scroll + bar + padding * 2 + gap).toBeLessThanOrEqual(cap);
  });
});
