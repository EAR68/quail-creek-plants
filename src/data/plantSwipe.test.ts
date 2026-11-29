import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  beginPlantSession,
  plantChangeAnnouncement,
  plantButtonAccessLabel,
  plantButtonLabel,
  plantEdgeHint,
  plantPlaceLabel,
  plantReturnOffset,
  plantReturnScroll,
  queuePlantReturn,
  plantSwipeEnabled,
  plantSwipeTarget,
  plantSessionForEntry,
  readPlantSession,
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

  it("clears the previous list when a plant opens without one", () => {
    const opened = beginPlantSession(["ocotillo", "lantana", "yucca"], "list");
    const listed = plantSessionForEntry(opened.token);
    expect(listed?.ids).toEqual(["ocotillo", "lantana", "yucca"]);
    expect(readPlantSession()?.ids).toEqual(["ocotillo", "lantana", "yucca"]);

    beginPlantSession(["ocotillo", "lantana", "yucca"], "list");
    expect(plantSessionForEntry(undefined)).toBeNull();
    expect(readPlantSession()).toBeNull();

    beginPlantSession(["ocotillo", "lantana", "yucca"], "favorites");
    expect(plantSessionForEntry("not-this-visit")).toBeNull();
    expect(readPlantSession()).toBeNull();
  });

  it("stops at the ends without wrapping", () => {
    expect(plantSwipeEnabled(1)).toBe(false);
    expect(plantSwipeEnabled(2)).toBe(true);
    expect(plantSwipeTarget(0, 11, "previous")).toEqual({ index: 0, edge: "first" });
    expect(plantSwipeTarget(10, 11, "next")).toEqual({ index: 10, edge: "last" });
    expect(plantSwipeTarget(2, 11, "next")).toEqual({ index: 3, edge: null });
    expect(plantEdgeHint("first")).toBe("This is the first plant in the list");
    expect(plantEdgeHint("last")).toBe("This is the last plant in the list");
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
    expect(plantPlaceLabel(2, 11)).toBe("3 of 11");
    expect(plantChangeAnnouncement("Ocotillo", 2, 11)).toBe("Ocotillo, 3 of 11");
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

  it("does not change plants from a horizontal swipe on the plant page", () => {
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const swipe = readFileSync("src/data/plantSwipe.ts", "utf8");
    expect(existsSync("src/components/PlantSwipePane.tsx")).toBe(false);
    expect(detail).not.toContain("PlantSwipePane");
    expect(detail).not.toContain("Gesture.Pan");
    expect(detail).not.toContain("onSwipe");
    expect(detail).not.toContain("plantSwipeLock");
    expect(swipe).not.toContain("plantSwipeLock");
    expect(swipe).not.toContain("plantSwipeDecision");
    expect(swipe).not.toContain('"worklet"');
    expect(detail).toContain("<PhotoGallery");
    expect(detail).toContain("PlantSwipeFooter");
    expect(gallery).toContain("Gesture.Pinch");
    expect(gallery).toContain("horizontal");
    expect(gallery).toContain("photoPagerLabel");
    expect(gallery).not.toContain("router.setParams");
    expect(gallery).not.toContain("plantSwipe");
  });

  it("wires the detail page without changing the photo viewer", () => {
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    const body = detail.slice(detail.indexOf("function PlantBody"));
    expect(body.indexOf("<PlantPagePhotos")).toBeGreaterThanOrEqual(0);
    expect(body.indexOf("<PlantPagePhotos")).toBeLessThan(body.indexOf("About"));
    expect(body).toContain("<PhotoGallery");
    expect(body).not.toContain("Gesture");
    expect(detail).toContain("PlantSwipeFooter");
    expect(detail).toContain("router.setParams");
    expect(detail).toContain("plantChangeAnnouncement");
    expect(detail).toContain("accessibilityActions");
    expect(detail).not.toContain("versionCode");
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
    expect(footer).toContain("plantFooterChoice");
    expect(footer).toContain("plantCounterLabel");
    expect(footer).not.toContain("edgeNote");
    expect(footer).not.toContain("numberOfLines");
    expect(footer).toContain('minHeight: theme.size.button');
    expect(footer).not.toMatch(/height:\s*theme\.size\.button/);
    expect(footer).toContain("gap: theme.space.sm");
    expect(footer).toContain('alignItems: "center"');
    expect(footer).toContain('hyphens: "none"');
    const page = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(page).toContain("plantSessionForEntry");
    expect(page).toContain("plantFooterIsSticky");
    expect(readFileSync("src/components/plantDetails.ts", "utf8")).toContain("clearPlantSession");
    expect(readFileSync("src/components/FactOfTheDay.tsx", "utf8")).toContain("onOpen(shown)");
    expect(readFileSync("src/components/FactOfTheDay.tsx", "utf8")).not.toContain("openPlantDetails");
    expect(readFileSync("src/app/(tabs)/index.tsx", "utf8")).toContain("openPlantDetails(target.id, target.commonName)");
    expect(readFileSync("src/app/(tabs)/index.tsx", "utf8")).toContain("plantNamedOnCard");
    expect(detail).not.toContain("First plant in this list");
    expect(detail).not.toContain("edgeNote");
    const screen = readFileSync("src/components/Screen.tsx", "utf8");
    const footerStyle = screen.slice(screen.indexOf("footer: {"), screen.indexOf("footerInner:"));
    expect(footerStyle).toContain('position: "absolute"');
    expect(footerStyle).toContain("bottom: 0");
  });
});
