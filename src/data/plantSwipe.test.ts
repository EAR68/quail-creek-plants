import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  beginPlantSession,
  plantChangeAnnouncement,
  plantButtonAccessLabel,
  plantButtonLabel,
  plantEdgeHint,
  plantEdgeOffset,
  plantFooterLayout,
  plantPlaceLabel,
  plantReturnOffset,
  plantReturnScroll,
  plantSwipeDecision,
  queuePlantReturn,
  plantSwipeEnabled,
  plantSwipeFromMoves,
  plantSwipeSlides,
  plantSwipeTarget,
  readPlantSession,
  PLANT_SWIPE_DISTANCE,
  PLANT_SWIPE_FLING,
} from "@/data/plantSwipe";

describe("plant to plant swipe", () => {
  it("keeps the order from the moment the page opens", () => {
    beginPlantSession(["ocotillo", "lantana", "yucca"], "list");
    const opened = readPlantSession();
    beginPlantSession(["yucca", "ocotillo", "lantana"], "map");
    expect(opened?.ids).toEqual(["ocotillo", "lantana", "yucca"]);
    expect(opened?.source).toBe("list");
    expect(readPlantSession()?.ids).toEqual(["yucca", "ocotillo", "lantana"]);
    expect(readPlantSession()?.ids).not.toBe(opened?.ids);
  });

  it("locks the first direction and ignores a later vertical drift", () => {
    expect(
      plantSwipeFromMoves([
        { dx: 4, dy: 2, velocityX: 0 },
        { dx: 24, dy: 8, velocityX: -100 },
        { dx: -70, dy: 30, velocityX: -200 },
      ]),
    ).toBe("next");
    expect(
      plantSwipeFromMoves([
        { dx: 3, dy: 20, velocityX: 0 },
        { dx: -90, dy: 24, velocityX: -PLANT_SWIPE_FLING },
      ]),
    ).toBe("none");
  });

  it("changes plants on a sideways drag or a fast fling, and not on a tap", () => {
    expect(
      plantSwipeDecision({ lock: "horizontal", dx: -(PLANT_SWIPE_DISTANCE + 8), dy: 10, velocityX: -50 }),
    ).toBe("next");
    expect(
      plantSwipeDecision({ lock: "horizontal", dx: PLANT_SWIPE_DISTANCE + 8, dy: 10, velocityX: 50 }),
    ).toBe("previous");
    expect(
      plantSwipeDecision({ lock: "horizontal", dx: -18, dy: 4, velocityX: -PLANT_SWIPE_FLING }),
    ).toBe("next");
    expect(plantSwipeDecision({ lock: "horizontal", dx: -50, dy: 30, velocityX: 0 })).toBe("none");
    expect(plantSwipeDecision({ lock: "undecided", dx: 6, dy: 2, velocityX: 0 })).toBe("none");
    expect(plantSwipeDecision({ lock: "vertical", dx: -80, dy: 10, velocityX: -2000 })).toBe("none");
  });

  it("stops at the ends without wrapping", () => {
    expect(plantSwipeEnabled(1)).toBe(false);
    expect(plantSwipeEnabled(2)).toBe(true);
    expect(plantSwipeTarget(0, 11, "previous")).toEqual({ index: 0, edge: "first" });
    expect(plantSwipeTarget(10, 11, "next")).toEqual({ index: 10, edge: "last" });
    expect(plantSwipeTarget(2, 11, "next")).toEqual({ index: 3, edge: null });
    expect(plantEdgeHint("first")).toBe("This is the first plant in the list");
    expect(plantEdgeHint("last")).toBe("This is the last plant in the list");
    const resisted = plantEdgeOffset(120, true, false);
    expect(resisted).toBeGreaterThan(0);
    expect(resisted).toBeLessThan(120);
    expect(plantEdgeOffset(-80, false, true)).toBeGreaterThan(-80);
    expect(plantEdgeOffset(-80, false, true)).toBeLessThan(0);
    expect(plantEdgeOffset(-80, true, false)).toBe(-80);
  });

  it("names the neighbor, the place, and the announcement", () => {
    expect(plantButtonLabel("previous")).toBe("‹\u00A0Previous plant");
    expect(plantButtonLabel("next")).toBe("Next plant\u00A0›");
    expect(plantButtonLabel("previous").charCodeAt(1)).toBe(0x00a0);
    expect(plantButtonLabel("next").charCodeAt("Next plant".length)).toBe(0x00a0);
    expect(plantButtonAccessLabel("previous", "Lantana")).toBe("Previous plant, Lantana");
    expect(plantButtonAccessLabel("next", "Red Yucca")).toBe("Next plant, Red Yucca");
    expect(plantButtonAccessLabel("next", null)).toBe("Next plant");
    expect(plantButtonAccessLabel("previous", "Lantana")).not.toMatch(/[‹›]/);
    expect(plantButtonAccessLabel("next", "Red Yucca")).not.toMatch(/[‹›]/);
    expect(plantFooterLayout(1).counterAbove).toBe(false);
    expect(plantFooterLayout(1.49).counterAbove).toBe(false);
    expect(plantFooterLayout(1.5).counterAbove).toBe(true);
    expect(plantFooterLayout(1.8).counterAbove).toBe(true);
    expect(plantPlaceLabel(2, 11)).toBe("3 of 11");
    expect(plantChangeAnnouncement("Ocotillo", 2, 11)).toBe("Ocotillo, 3 of 11");
    expect(plantSwipeSlides(true)).toBe(false);
    expect(plantSwipeSlides(false)).toBe(true);
    expect(plantReturnOffset(140, 80)).toBe(212);
    expect(plantReturnOffset(140, undefined)).toBeNull();
  });

  it("scrolls back to the ended plant only after that row has a position", () => {
    let queued = queuePlantReturn(null, null);
    queued = queuePlantReturn(queued, "slipper-plant");
    expect(queued).toBe("slipper-plant");
    expect(queuePlantReturn(queued, null)).toBe("slipper-plant");
    expect(plantReturnScroll(queued, 180, {})).toEqual({ id: "slipper-plant", y: null });
    expect(plantReturnScroll("slipper-plant", 180, { "slipper-plant": 980 })).toEqual({
      id: null,
      y: plantReturnOffset(180, 980),
    });
    expect(plantReturnScroll(null, 180, { "slipper-plant": 980 })).toEqual({ id: null, y: null });
    const hook = readFileSync("src/components/usePlantListReturn.ts", "utf8");
    expect(hook).toContain("queuePlantReturn");
    const place = hook.slice(hook.indexOf("function placeReturn"), hook.indexOf("function onListLayout"));
    const list = hook.slice(hook.indexOf("function onListLayout"), hook.indexOf("function onRowLayout"));
    const row = hook.slice(hook.indexOf("function onRowLayout"), hook.indexOf("return {"));
    expect(place).toContain("plantReturnScroll");
    expect(list).toContain("placeReturn()");
    expect(row).toContain("placeReturn()");
  });

  it("wires the detail page without changing the photo viewer", () => {
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    const pane = readFileSync("src/components/PlantSwipePane.tsx", "utf8");
    const swipe = readFileSync("src/data/plantSwipe.ts", "utf8");
    expect(detail.indexOf("<PhotoGallery")).toBeLessThan(detail.indexOf("<PlantSwipePane"));
    expect(detail).toContain("PlantSwipeFooter");
    expect(detail).toContain("router.setParams");
    expect(detail).toContain("plantChangeAnnouncement");
    expect(detail).toContain("accessibilityActions");
    expect(detail).not.toContain("versionCode");
    expect(pane).toContain("runOnJS(reportSwipe)");
    expect(pane).not.toMatch(/runOnJS\(\s*\(/);
    expect(pane).toContain("plantSwipeLock");
    expect(pane).toContain("plantEdgeOffset");
    for (const name of ["plantSwipeLock", "plantSwipeDecision", "plantEdgeOffset"]) {
      const at = swipe.indexOf(`function ${name}`);
      const body = swipe.slice(at, swipe.indexOf("}", at));
      expect(body).toContain('"worklet"');
    }
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    const browse = readFileSync("src/app/(tabs)/browse.tsx", "utf8");
    const favorites = readFileSync("src/app/(tabs)/favorites.tsx", "utf8");
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(home).toContain('openPlantFromList(plant.id, order, "list")');
    expect(browse).toContain('openPlantFromList(plant.id, order, "list")');
    expect(favorites).toContain('openPlantFromList(plant.id, order, "favorites")');
    expect(map).toContain('openPlantFromList');
    expect(map).toContain('"map"');
    expect(home).toContain("usePlantListReturn");
    expect(browse).toContain("usePlantListReturn");
    expect(favorites).toContain("usePlantListReturn");
    const footer = readFileSync("src/components/PlantSwipeFooter.tsx", "utf8");
    expect(footer).toContain("plantButtonLabel");
    expect(footer).toContain("plantButtonAccessLabel");
    expect(footer).toContain("plantEdgeHint");
    expect(footer).toContain("plantFooterLayout");
    expect(footer).not.toContain("edgeNote");
    expect(footer).not.toContain("numberOfLines");
    expect(footer).toContain('minHeight: theme.size.button');
    expect(footer).not.toMatch(/height:\s*theme\.size\.button/);
    expect(footer).toContain('width: "50%"');
    expect(footer).toContain('alignItems: "center"');
    expect(detail).not.toContain("First plant in this list");
    expect(detail).not.toContain("edgeNote");
    const screen = readFileSync("src/components/Screen.tsx", "utf8");
    const footerStyle = screen.slice(screen.indexOf("footer: {"), screen.indexOf("footerInner:"));
    expect(footerStyle).toContain('position: "absolute"');
    expect(footerStyle).toContain("bottom: 0");
  });
});
