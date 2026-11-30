import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { PIN_RADIUS, pinGroupTapPlan } from "@/components/mapPageScript";

const lat = 31.8937;
const lon = -110.9434;
/** Offsets a point east by meters. */
const east = (meters: number) => ({ latitude: lat, longitude: lon + meters / (111_320 * Math.cos((lat * Math.PI) / 180)) });

describe("tapping overlapping pins (UI Designer vc48 #2)", () => {
  it("zooms in until pins 10 m apart separate, instead of listing them", () => {
    const plan = pinGroupTapPlan([east(0), east(10)], { zoom: 14, ceiling: 19 });
    expect(plan.action).toBe("zoom");
    if (plan.action !== "zoom") return;
    // Two pin circles (radius PIN_RADIUS) no longer touch at the planned zoom (512px MapLibre tiles).
    const metersPerPixel = (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** plan.zoom;
    expect(10 / metersPerPixel).toBeGreaterThanOrEqual(2 * PIN_RADIUS);
    expect(plan.zoom).toBeLessThanOrEqual(19);
    expect(plan.center[0]).toBeCloseTo(east(5).longitude, 6);
  });

  it("lists them only when they still overlap at max zoom", () => {
    expect(pinGroupTapPlan([east(0), east(0.4)], { zoom: 18, ceiling: 19 }).action).toBe("list");
  });

  it("lists pins that share the same coordinates", () => {
    expect(pinGroupTapPlan([east(0), east(0), east(0)], { zoom: 12, ceiling: 19 }).action).toBe("list");
  });

  it("always zooms at least one level so a tap never does nothing", () => {
    const plan = pinGroupTapPlan([east(0), east(400)], { zoom: 13, ceiling: 19 });
    expect(plan).toMatchObject({ action: "zoom" });
    if (plan.action === "zoom") expect(plan.zoom).toBeGreaterThanOrEqual(14);
  });

  it("does not depend on text scale: the page plans from pin coordinates, not label hits", () => {
    const page = readFileSync("src/components/mapHtml.ts", "utf8");
    const tap = page.slice(page.indexOf("function handleTap"), page.indexOf("function fingerCount"));
    expect(tap).toContain("pinGroupTapPlan(");
    expect(tap).not.toContain("fontScale");
    // VC49-01: the list also carries each spot so Field check can show its own list.
    const listAt = tap.indexOf('post({ type: "cluster", ids: ids, spots:', tap.indexOf("pinGroupTapPlan("));
    expect(listAt).toBeGreaterThan(0);
  });
});
