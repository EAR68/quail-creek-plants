import { describe, expect, it } from "vitest";

import { FALLBACK_COPY, mapFallbackLayout } from "@/components/mapFallback";
import { theme } from "@/theme/theme";

const phone = { viewportHeight: 844, topInset: 12, bottomInset: 88, contentWidth: 390 };

const OFFLINE_COPY =
  "The map needs an internet connection. Check your Wi-Fi or data, and it will load automatically.";

describe("map fallback layout", () => {
  it("shows the offline message and a Try again target of at least 48dp", () => {
    expect(FALLBACK_COPY).toBe(OFFLINE_COPY);
    expect(theme.size.minTap).toBeGreaterThanOrEqual(48);
    expect(theme.size.button).toBeGreaterThanOrEqual(48);
  });

  it("centers the card at 100% and hides the map controls", () => {
    const layout = mapFallbackLayout({ ...phone, fontScale: 1 });
    expect(layout.showTitle).toBe(true);
    expect(layout.showCenter).toBe(false);
    expect(layout.showFilters).toBe(false);
    expect(layout.showZoom).toBe(false);
    expect(layout.showFixture).toBe(false);
    expect(layout.showOverlayList).toBe(false);
    expect(layout.centered).toBe(true);
    expect(layout.scroll).toBe(false);
    expect(layout.card).toBeLessThan(layout.space);
  });

  it("scrolls the card at 200% when the type no longer fits", () => {
    const layout = mapFallbackLayout({ ...phone, fontScale: 2 });
    expect(layout.showCenter).toBe(false);
    expect(layout.showFilters).toBe(false);
    expect(layout.showZoom).toBe(false);
    expect(layout.scroll).toBe(true);
    expect(layout.centered).toBe(false);
    expect(layout.card).toBeGreaterThan(layout.space);
  });
});
