import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { plants as bundled } from "@/data/catalog";
import {
  initialCatalogPublish,
  reduceCatalogPublish,
  STAGING_CATALOG_WAIT_MS,
} from "@/data/catalogPublish";
import { distanceLabel, distanceMeters } from "@/data/distance";
import { factOfTheDay, stableFactOfTheDay } from "@/data/dailyFact";
import { initialHomeListState, reduceHomeList } from "@/data/homeListOrder";
import { homeScreenModel, type HomeScreenModel } from "@/data/homeScreen";
import { sortByDistance } from "@/data/nearby";
import type { PlantView } from "@/data/types";

/** A cached reading about 0.3 mi from Ocotillo and Red Bird of Paradise, and farther from the other plants. */
const cache = { latitude: 31.89250398980439, longitude: -110.94834117522015 };
/** The first live fix, about 170 ft from Creosote Bush and 180 ft from Red Bird. */
const fix = { latitude: 31.893080150572725, longitude: -110.94339 };
const creosoteAt = { latitude: 31.893545619476264, longitude: -110.94339 };
const date = new Date(2026, 9, 25, 8, 30);

function spot(id: string, commonName: string, latitude: number, longitude: number): PlantView {
  const donor = bundled[0];
  if (!donor) throw new Error("The bundled catalog is empty.");
  return {
    ...donor,
    id,
    commonName,
    dailyFacts: [`A fact about ${commonName}.`],
    locations: [{ latitude, longitude }],
  };
}

function stagingCatalog(includeFactPlant: boolean): PlantView[] {
  const base = includeFactPlant ? bundled : bundled.filter((plant) => plant.id !== "tecoma-orange-jubilee");
  const extras = [
    spot("creosote-bush", "Creosote Bush", creosoteAt.latitude, creosoteAt.longitude),
    spot("barrel-cactus", "Barrel Cactus", 31.9, -110.95),
    spot("cholla", "Cholla", 31.91, -110.95),
    spot("fairy-duster", "Fairy Duster", 31.92, -110.95),
  ];
  const plants = [...base, ...extras];
  if (!includeFactPlant) plants.push(spot("jojoba", "Jojoba", 31.93, -110.95));
  return plants;
}

function paint(catalogReady: boolean, plants: readonly PlantView[], list: ReturnType<typeof initialHomeListState>): HomeScreenModel {
  return homeScreenModel({
    catalogReady,
    plants,
    listReady: list.pinned !== undefined,
    origin: list.pinned ?? null,
    date,
    factOffset: 0,
  });
}

describe("cold start home list", () => {
  it("paints the staging rows once, ordered by the live fix, with a stable fact", () => {
    const staging = stagingCatalog(true);
    expect(bundled).toHaveLength(7);
    expect(staging).toHaveLength(11);
    expect(distanceLabel(distanceMeters(cache, bundled.find((plant) => plant.id === "ocotillo")!.locations[0]!))).toBe("0.3 mi away");
    expect(distanceLabel(distanceMeters(cache, bundled.find((plant) => plant.id === "red-bird-of-paradise")!.locations[0]!))).toBe("0.3 mi away");
    expect(distanceMeters(cache, fix)).toBeGreaterThan(100);

    const bundledOrder = sortByDistance(bundled, cache).map((row) => row.plant.id);
    expect(bundledOrder.slice(0, 2)).toEqual(["ocotillo", "red-bird-of-paradise"]);

    const stable = stableFactOfTheDay(date);
    const swapped = factOfTheDay(staging, date);
    expect(stable?.plantId).toBe("tecoma-orange-jubilee");
    expect(stable?.commonName).toBe("Orange Jubilee (Orange Bells)");
    expect(stable?.text).toMatch(/plebeian sphinx moth/);
    expect(swapped?.plantId).not.toBe(stable?.plantId);

    let catalog = initialCatalogPublish(true, bundled);
    let list = initialHomeListState();
    const shots: HomeScreenModel[] = [];
    const snap = () => shots.push(paint(catalog.ready, catalog.plants, list));

    snap();
    list = reduceHomeList(list, { type: "permission", status: "granted" });
    snap();
    list = reduceHomeList(list, { type: "cached", fix: cache, ageMs: 120_000 });
    snap();
    expect(catalog.ready).toBe(false);
    expect(catalog.plants).toHaveLength(0);
    expect(catalog.fallback).toHaveLength(7);
    snap();
    list = reduceHomeList(list, { type: "fix", fix });
    snap();
    catalog = reduceCatalogPublish(catalog, { type: "resolved", plants: staging, savedNote: false });
    snap();
    list = reduceHomeList(list, { type: "focus" });
    list = reduceHomeList(list, { type: "focus" });
    const remounted = homeScreenModel({
      catalogReady: true,
      plants: staging,
      listReady: true,
      origin: list.pinned ?? null,
      date,
      factOffset: 0,
    });

    const painted = shots.filter((shot) => shot.rows !== null);
    expect(painted).toHaveLength(1);
    const rows = painted[0]!;
    expect(rows.count).toBe(11);
    expect(rows.rows?.map((row) => row.id).slice(0, 2)).toEqual(["creosote-bush", "red-bird-of-paradise"]);
    expect(rows.rows?.[0]?.distance).toBe("170 ft away");
    expect(rows.rows?.[1]?.distance).toBe("180 ft away");
    expect(rows.fact?.plantId).toBe("tecoma-orange-jubilee");
    expect(rows.fact?.text).toBe(stable?.text);
    expect(rows.seePlantId).toBe("tecoma-orange-jubilee");
    expect(shots.every((shot) => shot.fact?.plantId === "tecoma-orange-jubilee" && shot.fact.text === stable?.text)).toBe(true);
    expect(shots.filter((shot) => shot.count === 7)).toHaveLength(0);
    expect(remounted.rows?.map((row) => row.id)).toEqual(rows.rows?.map((row) => row.id));
    expect(remounted.fact?.text).toBe(rows.fact?.text);
  });

  it("shows the bundled catalog only after staging fails or times out", () => {
    expect(STAGING_CATALOG_WAIT_MS).toBeGreaterThanOrEqual(3000);
    const failed = reduceCatalogPublish(initialCatalogPublish(true, bundled), { type: "failure" });
    expect(failed.ready).toBe(true);
    expect(failed.savedNote).toBe(true);
    expect(failed.plants.map((plant) => plant.id)).toEqual(bundled.map((plant) => plant.id));

    const timedOut = reduceCatalogPublish(initialCatalogPublish(true, bundled), { type: "timeout" });
    expect(timedOut.plants).toHaveLength(7);
    expect(timedOut.savedNote).toBe(true);

    let list = initialHomeListState();
    list = reduceHomeList(list, { type: "permission", status: "granted" });
    list = reduceHomeList(list, { type: "cached", fix: cache, ageMs: 120_000 });
    list = reduceHomeList(list, { type: "fix", fix });
    const before = paint(false, [], list);
    const after = paint(true, timedOut.plants, list);
    expect(before.rows).toBeNull();
    expect(after.count).toBe(7);
    expect(after.rows?.[0]?.id).not.toBe(sortByDistance(bundled, cache)[0]?.plant.id);
    expect(after.fact?.plantId).toBe(before.fact?.plantId);
  });

  it("hides See this plant when the day's fact is missing from the settled catalog", () => {
    const staging = stagingCatalog(false);
    expect(staging).toHaveLength(11);
    expect(staging.some((plant) => plant.id === "tecoma-orange-jubilee")).toBe(false);
    const catalog = reduceCatalogPublish(initialCatalogPublish(true, bundled), {
      type: "resolved",
      plants: staging,
      savedNote: false,
    });
    let list = initialHomeListState();
    list = reduceHomeList(list, { type: "permission", status: "granted" });
    list = reduceHomeList(list, { type: "cached", fix: null, ageMs: null });
    list = reduceHomeList(list, { type: "fix", fix });
    const shown = paint(catalog.ready, catalog.plants, list);
    expect(shown.fact?.plantId).toBe("tecoma-orange-jubilee");
    expect(shown.seePlantId).toBeNull();
    expect(shown.count).toBe(11);
  });

  it("keeps a bundled build ready immediately and does not unload a settled catalog on refresh", () => {
    const local = initialCatalogPublish(false, bundled);
    expect(local.ready).toBe(true);
    expect(local.plants).toHaveLength(7);

    const settled = reduceCatalogPublish(initialCatalogPublish(true, bundled), {
      type: "resolved",
      plants: stagingCatalog(true),
      savedNote: false,
    });
    const refreshed = reduceCatalogPublish(settled, {
      type: "resolved",
      plants: stagingCatalog(true),
      savedNote: false,
    });
    expect(refreshed.ready).toBe(true);
    expect(refreshed.plants).toHaveLength(11);
  });

  it("keeps settle state above the home screen", () => {
    const root = readFileSync("src/app/_layout.tsx", "utf8");
    const tabs = readFileSync("src/app/(tabs)/_layout.tsx", "utf8");
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    const state = readFileSync("src/state/AppState.tsx", "utf8");
    const provider = readFileSync("src/state/CatalogProvider.tsx", "utf8");
    expect(root.indexOf("<AppStateProvider>")).toBeLessThan(root.indexOf("<Stack"));
    expect(tabs).not.toMatch(/<TabSlot[^>]*\skey=/);
    expect(home).not.toMatch(/<Screen[^>]*\skey=/);
    expect(state).toContain("function LocationProvider");
    expect(home).not.toContain("useOptionalLocation");
    expect(home).not.toContain("useReducer");
    expect(provider).toContain("initialCatalogPublish");
    expect(provider).toContain("reduceCatalogPublish");
    expect(provider).not.toContain("useState<PlantView[]>(() => withRemotePhotos(bundledCatalog.listPlants()");
    expect(readFileSync("src/app/(tabs)/favorites.tsx", "utf8")).toContain("catalog.ready");
    expect(readFileSync("src/app/(tabs)/browse.tsx", "utf8")).toContain("catalog.ready");
  });
});
