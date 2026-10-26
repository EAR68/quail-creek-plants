import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { distanceMeters } from "@/data/distance";
import { locationStrip } from "@/data/locationStrip";
import { sortByDistance } from "@/data/nearby";
import {
  HOME_LIST_CACHE_MAX_AGE_MS,
  HOME_LIST_CACHE_MAX_DRIFT_M,
  HOME_LIST_LOCATION_WAIT_MS,
  homeListFrames,
  homeListStripPhase,
  replaceLockOnOriginChange,
  stableRowOrder,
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

  it("sorts by the fresh fix when the cached fix is stale or far from it", () => {
    expect(HOME_LIST_CACHE_MAX_AGE_MS).toBe(60_000);
    expect(HOME_LIST_CACHE_MAX_DRIFT_M).toBe(100);
    const recentButFar = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: here, ageMs: 1_000 },
      { type: "fix", fix: farPoint },
    ]);
    expect(distanceMeters(here, farPoint)).toBeGreaterThan(HOME_LIST_CACHE_MAX_DRIFT_M);
    expect(ordered(recentButFar)).toEqual([{ ids: ["far", "near", "none"] }]);

    const cache = { latitude: 31.89, longitude: -110.94 };
    const fix = { latitude: 31.89 + 80 / 111_320, longitude: -110.94 };
    const local = [
      { id: "south", commonName: "South", locations: [cache] },
      { id: "north", commonName: "North", locations: [fix] },
    ];
    expect(distanceMeters(cache, fix)).toBeLessThanOrEqual(HOME_LIST_CACHE_MAX_DRIFT_M);
    const oldButClose = homeListFrames(local, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: cache, ageMs: HOME_LIST_CACHE_MAX_AGE_MS + 1 },
      { type: "fix", fix },
    ]);
    expect(ordered(oldButClose)).toEqual([{ ids: ["north", "south"] }]);
  });

  it("accepts a cache from the last minute when it is within 100 m of the fix", () => {
    const cache = { latitude: 31.89, longitude: -110.94 };
    const fix = { latitude: 31.89 + 80 / 111_320, longitude: -110.94 };
    expect(distanceMeters(cache, fix)).toBeLessThanOrEqual(HOME_LIST_CACHE_MAX_DRIFT_M);
    expect(distanceMeters(cache, fix)).toBeGreaterThan(50);
    const local = [
      { id: "south", commonName: "South", locations: [cache] },
      { id: "north", commonName: "North", locations: [fix] },
    ];
    const frames = homeListFrames(local, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: cache, ageMs: HOME_LIST_CACHE_MAX_AGE_MS },
      { type: "fix", fix },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["south", "north"] }]);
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

  it("falls back to the default order when the wait ends before a fix", () => {
    expect(HOME_LIST_LOCATION_WAIT_MS).toBe(30_000);
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: null },
      { type: "timeout" },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["far", "near", "none"] }]);
  });

  it("keeps the A to Z order when a fix arrives after the list has painted", () => {
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: null },
      { type: "timeout" },
      { type: "fix", fix: here },
      { type: "fix", fix: farPoint },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["far", "near", "none"] }]);
    expect(homeListStripPhase(true, null, "on")).toBe("found");
    expect(locationStrip(homeListStripPhase(true, null, "on")).message).toBe(
      "Location found. Tap Sort by distance.",
    );
    expect(homeListStripPhase(true, here, "on")).toBe("on");
    expect(locationStrip(homeListStripPhase(true, here, "on")).message).toContain("Closest plants first");
  });

  it("does not sort by a cached fix when the fresh fix never arrives", () => {
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: here, ageMs: 0 },
      { type: "timeout" },
    ]);
    expect(ordered(frames)).toEqual([{ ids: ["far", "near", "none"] }]);
  });

  it("re-sorts on pull-to-refresh and keeps that order when the screen focuses again", () => {
    const cache = { latitude: 31.89, longitude: -110.94 };
    const fix = { latitude: 31.89 + 80 / 111_320, longitude: -110.94 };
    const local = [
      { id: "south", commonName: "South", locations: [cache] },
      { id: "north", commonName: "North", locations: [fix] },
    ];
    const launch = [
      { type: "permission" as const, status: "granted" as const },
      { type: "cached" as const, fix: cache, ageMs: 1_000 },
      { type: "fix" as const, fix },
    ];
    expect(ordered(homeListFrames(local, launch))).toEqual([{ ids: ["south", "north"] }]);
    expect(ordered(homeListFrames(local, [...launch, { type: "focus" }, { type: "focus" }]))).toEqual([
      { ids: ["south", "north"] },
    ]);
    expect(ordered(homeListFrames(local, [...launch, { type: "refresh" }])).map((frame) => frame.ids)).toEqual([
      ["south", "north"],
      ["north", "south"],
    ]);
  });

  it("keeps a settled home order when a later catalog arrives", () => {
    expect(stableRowOrder(["ocotillo", "lantana"], ["creosote-bush", "lantana", "ocotillo"])).toEqual([
      "ocotillo",
      "lantana",
      "creosote-bush",
    ]);
    expect(stableRowOrder(null, ["lantana", "ocotillo"])).toEqual(["lantana", "ocotillo"]);
    expect(stableRowOrder(["slipper-plant"], ["lantana", "ocotillo"])).toEqual(["lantana", "ocotillo"]);
  });

  it("does not reorder when staging arrives after the first paint", () => {
    const frames = homeListFrames(plants, [
      { type: "permission", status: "granted" },
      { type: "cached", fix: null },
      { type: "timeout" },
      { type: "fix", fix: here },
    ]);
    const visible = ordered(frames);
    expect(visible).toEqual([{ ids: ["far", "near", "none"] }]);
    const withStaging = stableRowOrder(["far", "near", "none"], ["near", "creosote-bush", "far", "none"]);
    expect(withStaging).toEqual(["far", "near", "none", "creosote-bush"]);
    expect(locationStrip(homeListStripPhase(true, null, "on")).message).toBe(
      "Location found. Tap Sort by distance.",
    );
    expect(locationStrip(homeListStripPhase(true, null, "nofix")).message).toBe(
      "📍 Showing all Quail Creek plants, A to Z.",
    );
  });

  it("keeps the no-location alphabetical order when staging arrives late", () => {
    const bundled = [
      { id: "ocotillo", commonName: "Ocotillo", locations: [] },
      { id: "lantana", commonName: "Lantana", locations: [] },
    ];
    const settled = sortByDistance(bundled, null).map((row) => row.plant.id);
    expect(settled).toEqual(["lantana", "ocotillo"]);
    const staging = [
      ...bundled,
      { id: "creosote-bush", commonName: "Creosote Bush", locations: [] },
    ];
    const resorted = sortByDistance(staging, null).map((row) => row.plant.id);
    expect(resorted).toEqual(["creosote-bush", "lantana", "ocotillo"]);
    expect(stableRowOrder(settled, resorted)).toEqual(["lantana", "ocotillo", "creosote-bush"]);
    expect(replaceLockOnOriginChange(["lantana", "ocotillo"], "", "31.89,-110.94", ["ocotillo", "lantana"])).toEqual([
      "ocotillo",
      "lantana",
    ]);
    expect(replaceLockOnOriginChange(["lantana", "ocotillo"], "", "", ["ocotillo", "lantana"])).toEqual([
      "lantana",
      "ocotillo",
    ]);
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    expect(home.match(/setLockedOrder\(null\)/g)).toHaveLength(1);
    expect(home).toContain("stableRowOrder");
  });

  it("keeps the home list hidden until that single order is ready", () => {
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    const hook = readFileSync("src/hooks/useOptionalLocation.ts", "utf8");
    expect(home).toContain("homeScreenModel");
    expect(home).toContain("catalog.ready");
    expect(home).toContain("Loading plants…");
    expect(home).toContain("noteHomeFocus");
    expect(home).toContain("pinListOrder");
    expect(home).toContain("useFocusEffect");
    expect(home).not.toContain("factOfTheDay(");
    expect(home).not.toContain("sortByDistance");
    expect(home.indexOf("model.loading")).toBeLessThan(home.indexOf("shownIds.map"));
    expect(home).toContain("stableRowOrder");
    const reader = hook.slice(hook.indexOf("async function readKnownThenCurrent"));
    const beforeFix = reader.slice(0, reader.indexOf("getCurrentPositionAsync"));
    expect(beforeFix).toContain("hasServicesEnabledAsync");
    expect(beforeFix).not.toContain('publish(fix');
    expect(beforeFix).not.toContain('"on"');
    expect(hook).toContain("ageMs");
    expect(hook).toContain("getLastKnownPositionAsync");
    expect(hook.indexOf("hasServicesEnabledAsync")).toBeLessThan(hook.indexOf("getLastKnownPositionAsync"));
    expect(hook.indexOf("getLastKnownPositionAsync")).toBeLessThan(hook.indexOf("getCurrentPositionAsync"));
    expect(hook).toContain("HOME_LIST_LOCATION_WAIT_MS");
    expect(homeListStripPhase(false, null, "idle")).toBe("asking");
    expect(homeListStripPhase(true, here, "on")).toBe("on");
    expect(homeListStripPhase(true, null, "denied")).toBe("denied");
    expect(homeListStripPhase(true, null, "services-off")).toBe("services-off");
    expect(homeListStripPhase(true, null, "nofix")).toBe("idle");
    expect(homeListStripPhase(true, null, "asking")).toBe("idle");
    expect(homeListStripPhase(true, null, "on")).toBe("found");
  });
});
