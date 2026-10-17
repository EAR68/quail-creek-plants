import { describe, expect, it } from "vitest";

import { CHIP_EDGE_MARGIN, MIN_MAP_VIEW, focusPadding } from "@/components/mapPageScript";
import { focusReach, focusedMapLayout, plantCardFit, plantCardMaxHeight, plantCardScrollMax } from "@/components/plantCard";
import { mapChrome, mapPadding } from "@/components/safeInset";
import { controlStackBottom } from "@/components/toolRow";

describe("plant card", () => {
  it("caps the open plant card at half the map at 200% text", () => {
    const available = 844;
    const cap = plantCardMaxHeight(available);
    expect(cap).toBe(422);
    expect(cap).toBeLessThanOrEqual(available / 2);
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

  it("keeps the pin, its chip, and 24dp visible at 390x600 and 844x390", () => {
    const viewports = [
      { width: 390, height: 600 },
      { width: 844, height: 390 },
    ];
    for (const scale of [1, 2]) {
      for (const viewport of viewports) {
        const controlsBottom = controlStackBottom(viewport.width, scale);
        const fit = plantCardFit(viewport.height, { fontScale: scale, controlsBottom });
        const headerTop = viewport.height - fit.sheetHeight;
        expect(fit.sheetHeight).toBeGreaterThan(0);
        expect(fit.sheetHeight).toBeLessThanOrEqual(viewport.height);
        expect(headerTop).toBeGreaterThanOrEqual(0);
        expect(headerTop + Math.min(fit.headerHeight, fit.sheetHeight)).toBeLessThanOrEqual(viewport.height);
        if (!fit.pinFits) {
          expect(fit.collapsed).toBe(true);
          continue;
        }
        const pad = focusPadding(
          mapPadding({
            ...mapChrome(0),
            titleTop: 0,
            zoomTop: 0,
            toolsTop: controlsBottom,
            sheetHeight: fit.sheetHeight,
            fontScale: scale,
          }),
          viewport,
        );
        const reach = focusReach(scale);
        const pinY = (pad.top + (viewport.height - pad.bottom)) / 2;
        expect(pinY - reach).toBeGreaterThanOrEqual(controlsBottom + CHIP_EDGE_MARGIN);
        expect(pinY + reach).toBeLessThanOrEqual(viewport.height - fit.sheetHeight - CHIP_EDGE_MARGIN);
        expect(pad.top + pad.bottom + MIN_MAP_VIEW).toBeLessThanOrEqual(viewport.height);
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
    expect(short.collapsed).toBe(true);
    expect(phone.pinFits).toBe(true);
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
