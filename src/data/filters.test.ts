import { describe, expect, it } from "vitest";

import { applyFilters, categoryOptions, emptyFilters, habitsMatch, traitOptions } from "@/data/filters";
import { lookCloserForMonth } from "@/data/lookCloser";
import { sortByDistance } from "@/data/nearby";
import type { PlantView } from "@/data/types";
import { createFavoritesStore, createMemoryStore } from "@/services/favoritesStore";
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

    const none = applyFilters(plants, { ...emptyFilters(), categories: ["Grass"] });
    expect(none).toEqual([]);
    expect(categoryOptions(plants)).not.toContain("Tree");
    expect(categoryOptions(plants)).not.toContain("Grass");
    expect(categoryOptions([plant({ id: "only", commonName: "Only", category: "Shrub", edible: true })])).toEqual([
      "Shrub",
    ]);
    expect(
      traitOptions([plant({ id: "only", commonName: "Only", category: "Shrub", edible: true })]),
    ).toEqual(["edible"]);
    expect(traitOptions(plants)).not.toContain("edible");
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
