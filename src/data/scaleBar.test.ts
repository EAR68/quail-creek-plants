import { describe, expect, it } from "vitest";

import { SCALE_BAR_STEPS, scaleBar } from "@/data/fieldCheck";

/** MapLibre zoom uses 512px tiles: 78271.517 m per pixel at zoom 0 on the equator. */
const mpp = (lat: number, zoom: number) => (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;

describe("move-mode scale bar (VC48-03)", () => {
  it("uses the standard 1/2/5/10/20 m steps", () => {
    expect(SCALE_BAR_STEPS).toEqual([1, 2, 5, 10, 20]);
  });

  it("picks the longest step that fits and sizes it to the map at that zoom", () => {
    const lat = 31.89;
    const cases: [number, number][] = [[18, 20], [19, 10], [20, 5], [21, 2], [22, 1]];
    for (const [zoom, meters] of cases) {
      const bar = scaleBar(lat, zoom, 120);
      expect({ zoom, meters: bar.meters }).toEqual({ zoom, meters });
      expect(Math.abs(bar.width - meters / mpp(lat, zoom))).toBeLessThan(1);
      expect(bar.width).toBeLessThanOrEqual(120);
    }
  });

  it("changes when the map zooms", () => {
    expect(scaleBar(31.89, 18).meters).not.toBe(scaleBar(31.89, 20).meters);
  });
});

describe("Was here marker scale (VC48-03 follow-on)", () => {
  it("places the old pin at the true on-map distance for the current zoom", async () => {
    const { wasHereOffset } = await import("@/data/fieldCheck");
    const origin = { latitude: 31.89, longitude: -110.94 };
    const draft = { latitude: 31.89 - 10 / 111_320, longitude: -110.94 };
    for (const zoom of [17, 18, 19]) {
      const here = wasHereOffset(origin, draft, zoom);
      expect(Math.abs(here.y + 10 / mpp(draft.latitude, zoom))).toBeLessThan(0.5);
    }
  });

  it("the screen passes the live map zoom to the marker", async () => {
    const { readFileSync } = await import("node:fs");
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("wasHereOffset(origin, draft, mapZoom)");
  });
});
