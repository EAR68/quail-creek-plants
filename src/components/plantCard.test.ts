import { describe, expect, it } from "vitest";

import { CARD_MARGIN, LABEL_HEIGHT, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";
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
