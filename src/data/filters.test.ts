import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  applyFilters,
  categoryOptions,
  chipChrome,
  emptyFilters,
  familyOptions,
  habitGroups,
  habitsMatch,
  traitOptions,
} from "@/data/filters";
import { lookCloserForMonth } from "@/data/lookCloser";
import { sortByDistance } from "@/data/nearby";
import type { PlantView } from "@/data/types";
import { FAVORITES_KEY, createFavoritesStore, createMemoryStore } from "@/services/favoritesStore";
import { adaptCatalog } from "@/data/adaptPlant";
import catalog from "../../catalog/plants.json";

const plants = adaptCatalog(catalog);

function plant(partial: Partial<PlantView> & Pick<PlantView, "id" | "commonName">): PlantView {
  return {
    otherNames: [],
    habits: [],
    native: false,
    nativeLabel: "Planted",
    funFacts: [],
    dailyFacts: [],
    edible: false,
    attractsWildlife: false,
    lookCloser: [],
    photos: [],
    locations: [],
    sections: [],
    sources: [],
    ...partial,
  };
}

describe("filters and nearby", () => {
  it("matches life-cycle axes and shared filters", () => {
    expect(habitsMatch(["perennial", "evergreen"], ["perennial", "evergreen"])).toBe(true);
    expect(habitsMatch(["perennial", "deciduous"], ["evergreen"])).toBe(false);
    expect(habitsMatch(["perennial"], ["perennial", "annual"])).toBe(true);

    const shrubs = applyFilters(plants, { ...emptyFilters(), categories: ["Shrub"] });
    expect(shrubs.length).toBeGreaterThan(0);
    expect(shrubs.every((item) => item.category === "Shrub")).toBe(true);

    const grasses = applyFilters(plants, { ...emptyFilters(), categories: ["Grass"] });
    expect(grasses.map((item) => item.id)).toEqual(["blue-grama", "buffelgrass", "pink-muhly"]);
    expect(categoryOptions(plants)).toContain("Tree");
    expect(categoryOptions(plants)).toContain("Grass");
    expect(categoryOptions([plant({ id: "only", commonName: "Only", category: "Shrub", edible: true })])).toEqual([
      "Shrub",
    ]);
    expect(
      traitOptions([plant({ id: "only", commonName: "Only", category: "Shrub", edible: true })]),
    ).toEqual(["edible"]);
    expect(traitOptions(plants)).toEqual(["edible", "wildlife"]);
  });

  it("keeps every plant when every option in each filter group is on", () => {
    const groups = habitGroups(plants);
    expect(groups.foliage).toContain("leaf-unspecified");
    expect(habitsMatch(["perennial"], ["perennial", "evergreen"])).toBe(false);
    expect(habitsMatch(["perennial"], ["perennial", "leaf-unspecified"])).toBe(true);

    const habits = [...groups.cycle, ...groups.foliage];
    const allOn = applyFilters(plants, {
      ...emptyFilters(),
      categories: categoryOptions(plants),
      families: familyOptions(plants),
      habits,
    });
    expect(allOn.map((plant) => plant.id).sort()).toEqual(plants.map((plant) => plant.id).sort());

    const everyTrait = applyFilters(plants, { ...emptyFilters(), traits: traitOptions(plants) });
    expect(everyTrait.every((plant) => plant.edible && plant.attractsWildlife)).toBe(true);
    expect(everyTrait.map((plant) => plant.id)).toEqual([
      "autumn-sage",
      "date-palm",
      "elephant-bush",
      "engelmann-prickly-pear",
      "jojoba",
      "live-oak",
      "mexican-fan-palm",
      "olive",
      "parrys-agave",
      "purple-leaf-plum",
      "rosemary",
      "saguaro",
      "santa-rita-prickly-pear",
      "texas-olive",
      "velvet-mesquite",
    ]);
  });

  it("does not change chip width when a filter turns on", () => {
    const off = chipChrome(false);
    const on = chipChrome(true);
    expect(off.prefix).toBe("");
    expect(on.prefix).toBe("");
    expect(off.borderWidth).toBe(2);
    expect(on.borderWidth).toBe(off.borderWidth);
    expect(on.fontWeight).toBe(off.fontWeight);
    expect(off.borderColor).toBe("#8A7B6A");
    expect(on.backgroundColor).toBe("#2F5D3A");
    expect(on.color).toBe("#FFFFFF");
    expect(off.color).toBe("#1F1A17");
  });

  it("sorts closest plants first and keeps nameless spots last", () => {
    const rows = sortByDistance(
      [
        plant({
          id: "far",
          commonName: "Far",
          locations: [{ latitude: 32.2, longitude: -110.94 }],
        }),
        plant({
          id: "near",
          commonName: "Near",
          locations: [{ latitude: 31.891, longitude: -110.94 }],
        }),
        plant({ id: "none", commonName: "None" }),
      ],
      { latitude: 31.89, longitude: -110.94 },
    );
    expect(rows.map((row) => row.plant.id)).toEqual(["near", "far", "none"]);
    expect(rows[0]?.meters).toBeLessThan(rows[1]?.meters ?? 0);
  });

  it("shows this month's look closer prompts only", () => {
    const jubilee = plants.find((item) => item.id === "tecoma-orange-jubilee");
    expect(jubilee).toBeDefined();
    expect(lookCloserForMonth(jubilee?.lookCloser ?? [], 10).length).toBeGreaterThan(0);
    expect(lookCloserForMonth(jubilee?.lookCloser ?? [], 3)).toEqual([]);
  });

  it("loads favorites that were already stored under the saved-plants key", async () => {
    expect(FAVORITES_KEY).toBe("quail-creek-plants.saved");
    const memory = createMemoryStore({
      [FAVORITES_KEY]: JSON.stringify(["ocotillo", "lantana"]),
    });
    const store = createFavoritesStore(memory);
    expect(await store.load()).toEqual(["ocotillo", "lantana"]);
    const provider = readFileSync("src/state/AppState.tsx", "utf8");
    expect(provider).toContain("deviceFavorites.load()");
    expect(provider).toContain("deviceFavorites.save(");
  });

  it("saves favorite ids on the device store", async () => {
    const memory = createMemoryStore();
    const store = createFavoritesStore(memory);
    expect(await store.load()).toEqual([]);
    await store.save(["ocotillo", "ocotillo", ""]);
    expect(await store.load()).toEqual(["ocotillo"]);
    await memory.setItem("quail-creek-plants.saved", "not json");
    expect(await store.load()).toEqual([]);
  });
});
