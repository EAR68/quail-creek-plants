import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import { searchPlants } from "@/data/searchPlants";
import catalog from "../../catalog/plants.json";

const plants = adaptCatalog(catalog);

function ids(query: string): string[] {
  return searchPlants(plants, query).map((plant) => plant.id);
}

describe("plant search", () => {
  it("finds a plant by common name, other name, or scientific name", () => {
    expect(ids("ocotillo")[0]).toBe("ocotillo");
    expect(ids("orange bells")).toContain("tecoma-orange-jubilee");
    expect(ids("jimson")).toContain("sacred-datura");
    expect(ids("Fouquieria splendens")[0]).toBe("ocotillo");
    expect(ids("Hesperaloe")[0]).toBe("red-yucca");
    expect(ids("lady's slipper")).toContain("slipper-plant");
  });

  it("forgives a small typo", () => {
    expect(ids("ocotilo")[0]).toBe("ocotillo");
    expect(ids("jubile")).toContain("tecoma-orange-jubilee");
    expect(ids("lantna")).toContain("lantana");
    expect(ids("datra")).toContain("sacred-datura");
  });

  it("ignores extra spaces and capital letters", () => {
    expect(ids("  OcOtIlLo  ")[0]).toBe("ocotillo");
  });

  it("does not search until there are two letters", () => {
    expect(ids("")).toEqual([]);
    expect(ids("a")).toEqual([]);
    expect(ids("   z ")).toEqual([]);
  });

  it("returns nothing when nothing is close", () => {
    expect(ids("pineapple pizza")).toEqual([]);
  });

  it("matches names only, not the description or other sections", () => {
    expect(ids("leaflets")).toEqual([]);
    expect(ids("toothed leaflets")).toEqual([]);
    expect(ids("plebeian sphinx")).toEqual([]);
    expect(ids("ocotillo").length).toBeGreaterThan(0);
  });
});
