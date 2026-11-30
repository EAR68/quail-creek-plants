import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { fieldCheckBarHeight, fieldControlsTop, fieldTileBannerTop } from "@/data/fieldCheck";

describe("VC54-06: at 2x Field check's tile banner clears Center on me and Zoom in", () => {
  // QA's emulator at 2x: status bar 24, the bar measured 76 dp tall (one-line title), banner 129 dp (3 lines).
  const safeTop = 24;
  const barBottom = 24 + 76;
  const banner = 129;

  it("sits under the measured bar, not the two-line estimate (which put it 31 dp lower)", () => {
    expect(fieldCheckBarHeight(2)).toBeGreaterThan(76);
    expect(fieldTileBannerTop({ safeTop, fontScale: 2, measuredBarBottom: barBottom })).toBe(barBottom + 8);
  });

  it("its bottom stays at least 8 dp above the controls, which sit under the measured top chrome (bar + banner space)", () => {
    for (const fontScale of [1, 1.3, 1.5, 2]) {
      const top = fieldTileBannerTop({ safeTop, fontScale, measuredBarBottom: barBottom });
      // FieldCheckMode's top chrome: the bar, then the banner's space (banner + 16).
      const measuredTop = barBottom + banner + 16;
      const controls = fieldControlsTop({ safeTop, fontScale, offline: false, tiles: true, measuredTop });
      expect(top + banner + 8).toBeLessThanOrEqual(controls);
    }
  });

  it("before the bar is measured, falls back to the estimate", () => {
    expect(fieldTileBannerTop({ safeTop, fontScale: 1 })).toBe(safeTop + fieldCheckBarHeight(1) + 8);
  });

  it("the map screen places the banner with it, from the bar bottom FieldCheckMode reports", () => {
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("fieldTileBannerTop({ safeTop, fontScale, measuredBarBottom: fieldBarBottom })");
    expect(screen).toContain("onBarBottom={setFieldBarBottom}");
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("props.onBarBottom?.(");
  });
});
