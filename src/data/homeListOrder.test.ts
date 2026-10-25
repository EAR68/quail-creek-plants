import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { sortByDistance } from "@/data/nearby";
import {
  HOME_LIST_LOCATION_WAIT_MS,
  homeListFrames,
  homeListStripPhase,
  type HomeListFrame,
} from "@/data/homeListOrder";

const here = { latitude: 31.89, longitude: -110.94 };
const farPoint = { latitude: 32.2, longitude: -110.94 };
const plants = [
  { id: "far", commonName: "Far", locations: [farPoint] },
  { id: "near", commonName: "Near", locations: [{ latitude: 31.891, longitude: -110.94 }] },
  { id: "none", commonName: "None", locations: [] },
];

function ordered(frames: readonly HomeListFrame[]): HomeListFrame[] {
  return frames.filter((frame) => frame.ids !== null);
}

describe("home list order", () => {
  it("renders one ordered list when the fix arrives", () => {
    // Today's screen sorts with location=null, paints A to Z, then sorts again.
    const jumpy = [null, here].map((origin) => sortByDistance(plants, origin).map((row) => row.plant.id));
    expect(jumpy).toHaveLength(2);
    expect(jumpy[0]).toEqual(["far", "near", "none"]);
    expect(jumpy[1]).toEqual(["near", "far", "none"]);

    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: null },
      { type: "fix", fix: here },
    ]);
    const visible = ordered(frames);
    expect(frames[0]?.ids).toBeNull();
    expect(visible).toHaveLength(1);
    expect(visible[0]?.ids).toEqual(["near", "far", "none"]);
  });

  it("orders from the cached fix and keeps that order when a fresher fix arrives", () => {
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: here },
      { type: "fix", fix: farPoint },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["near", "far", "none"] }]);
  });

  it("shows the default order immediately when permission is denied or still unasked", () => {
    expect(ordered(homeListFrames(plants, [{ type: "permission", status: "denied" }]))).toEqual([
      { ids: ["far", "near", "none"] },
    ]);
    expect(ordered(homeListFrames(plants, [{ type: "permission", status: "undetermined" }]))).toEqual([
      { ids: ["far", "near", "none"] },
    ]);
    expect(homeListFrames(plants, [])).toEqual([{ ids: null }]);
  });

  it("shows the default order when the wait ends before permission answers", () => {
    expect(ordered(homeListFrames(plants, [{ type: "timeout" }]))).toEqual([{ ids: ["far", "near", "none"] }]);
  });

  it("falls back to the default order at the timeout and ignores a late fix", () => {
    expect(HOME_LIST_LOCATION_WAIT_MS).toBe(3000);
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: null },
      { type: "timeout" },
      { type: "fix", fix: here },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["far", "near", "none"] }]);
  });

  it("re-sorts on pull-to-refresh and on the next focus", () => {
    const launch = [
      { type: "permission" as const, status: "granted" as const },
      { type: "cached" as const, fix: here },
      { type: "fix" as const, fix: farPoint },
    ];
    expect(ordered(homeListFrames(plants, [...launch, { type: "focus" }]))).toEqual([
      { ids: ["near", "far", "none"] },
    ]);
    expect(ordered(homeListFrames(plants, [...launch, { type: "focus" }, { type: "focus" }])).map((frame) => frame.ids)).toEqual([
      ["near", "far", "none"],
      ["far", "near", "none"],
    ]);
    expect(ordered(homeListFrames(plants, [...launch, { type: "refresh" }])).map((frame) => frame.ids)).toEqual([
      ["near", "far", "none"],
      ["far", "near", "none"],
    ]);
  });

  it("keeps the home list hidden until that single order is ready", () => {
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    const hook = readFileSync("src/hooks/useOptionalLocation.ts", "utf8");
    expect(home).toContain("listReady");
    expect(home).toContain("Finding plants near you…");
    expect(home).toContain("noteHomeFocus");
    expect(home).toContain("pinListOrder");
    expect(home).toContain("useFocusEffect");
    expect(home).not.toContain("sortByDistance(filtered, location)");
    expect(home.indexOf("listReady ?")).toBeLessThan(home.indexOf("rows.map"));
    expect(hook).toContain("getLastKnownPositionAsync");
    expect(hook.indexOf("getLastKnownPositionAsync")).toBeLessThan(hook.indexOf("getCurrentPositionAsync"));
    expect(hook).toContain("HOME_LIST_LOCATION_WAIT_MS");
    expect(homeListStripPhase(false, null, "idle")).toBe("asking");
    expect(homeListStripPhase(true, here, "on")).toBe("on");
    expect(homeListStripPhase(true, null, "off")).toBe("off");
    expect(homeListStripPhase(true, null, "on")).toBe("idle");
  });
});
