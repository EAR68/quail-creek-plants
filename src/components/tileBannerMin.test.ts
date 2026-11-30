import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { TILE_BANNER_MIN_MS, tileBannerHideDelay } from "@/components/mapTiles";

describe("VC54-04: the tile banner stays up long enough to read", () => {
  it("keeps 'Part of the map didn't load' up for at least 8 s after it shows", () => {
    expect(TILE_BANNER_MIN_MS).toBeGreaterThanOrEqual(8000);
    expect(tileBannerHideDelay(1000, 1500)).toBe(7500);
    expect(tileBannerHideDelay(1000, 9000)).toBe(0);
    expect(tileBannerHideDelay(1000, 20000)).toBe(0);
    expect(tileBannerHideDelay(null, 5)).toBe(0);
  });

  it("PlantMap waits that long on tiles-ready and cancels the wait if tiles fail again", () => {
    const source = readFileSync("src/components/PlantMap.tsx", "utf8");
    const ready = source.slice(source.indexOf('message.type === "tiles-ready"'));
    expect(ready.slice(0, 900)).toContain("tileBannerHideDelay(");
    const incomplete = source.slice(source.indexOf('message.type === "tiles-incomplete"'));
    expect(incomplete.slice(0, 900)).toContain("clearTimeout(bannerHideTimer.current)");
  });
});
