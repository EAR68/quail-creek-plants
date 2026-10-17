import { describe, expect, it } from "vitest";

import { CARD_MARGIN, LABEL_HEIGHT, MIN_MAP_VIEW, PIN_RADIUS, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";
import { plantCardMaxHeight, plantCardScrollMax } from "@/components/plantCard";
import { mapChrome, mapPadding } from "@/components/safeInset";

describe("plant card", () => {
  it("caps the open plant card at half the map at 200% text", () => {
    const available = 844;
    const cap = plantCardMaxHeight(available);
    expect(cap).toBe(422);
    expect(cap).toBeLessThanOrEqual(available / 2);
    const pad = mapPadding({ ...mapChrome(0), sheetHeight: cap });
    expect(pad.bottom).toBe(cap + SELECTED_PIN_RADIUS + LABEL_HEIGHT + CARD_MARGIN);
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
    expect(atLargeText.bottom).toBe(
      tallCard + SELECTED_PIN_RADIUS + Math.ceil(LABEL_HEIGHT * 2) + CARD_MARGIN,
    );
  });

  it("caps the card so the pin and label fit at 390x600 and 844x390 at 200% text", () => {
    const viewports = [
      { width: 390, height: 600, topInset: 200 },
      { width: 844, height: 390, topInset: 160 },
    ];
    for (const viewport of viewports) {
      const cap = plantCardMaxHeight(viewport.height, { fontScale: 2, topInset: viewport.topInset });
      const pad = mapPadding({
        ...mapChrome(0),
        titleTop: 0,
        zoomTop: 0,
        toolsTop: viewport.topInset - PIN_RADIUS - 8,
        sheetHeight: cap,
        fontScale: 2,
      });
      expect(cap).toBeLessThan(viewport.height / 2);
      expect(cap).toBeGreaterThan(0);
      expect(pad.top + pad.bottom + MIN_MAP_VIEW).toBeLessThanOrEqual(viewport.height);
      expect(pad.bottom).toBeGreaterThanOrEqual(
        cap + SELECTED_PIN_RADIUS + Math.ceil(LABEL_HEIGHT * 2) + CARD_MARGIN,
      );
    }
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
