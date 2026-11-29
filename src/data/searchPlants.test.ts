import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import { searchPlants } from "@/data/searchPlants";
import type { PlantView } from "@/data/types";
import catalog from "../../catalog/plants.json";

const plants = adaptCatalog(catalog);

function ids(query: string): string[] {
  return searchPlants(plants, query).map((plant) => plant.id);
}

describe("plant search", () => {
  it("finds a plant by common name, other name, or scientific name", () => {
    expect(ids("ocotillo")[0]).toBe("ocotillo");
    expect(ids("orange bells")).toContain("tecoma-orange-jubilee");
    expect(ids("thorn apple")).toContain("sacred-datura");
    expect(ids("Fouquieria splendens")[0]).toBe("ocotillo");
    expect(ids("Hesperaloe")[0]).toBe("red-yucca");
    expect(ids("lady's slipper")).toContain("slipper-plant");
  });

  it("matches a word prefix and ignores a fuzzy lookalike", () => {
    expect(ids("ocotil")[0]).toBe("ocotillo");
    expect(ids("jubile")).toContain("tecoma-orange-jubilee");
    expect(ids("lant")).toContain("lantana");
    expect(ids("cotillo")).toEqual([]);
    expect(ids("ocotilo")).toEqual([]);
    expect(ids("lantna")).toEqual([]);
    expect(ids("datra")).toEqual([]);
    expect(ids("curly")).toEqual([]);
    expect(ids("ant")).toEqual([]);
    expect(ids("ell")).toEqual([]);
    expect(ids("apps")).toEqual([]);
    expect(ids("candles")).toEqual([]);
    expect(ids("comes")).toEqual([]);
  });

  it("does not match notes, glosses, or words inside a name", () => {
    for (const query of ["state", "renamed", "devil", "little", "widely", "ant", "old", "used"]) {
      expect(ids(query)).toEqual([]);
    }
    const tecoma = plants.find((plant) => plant.id === "tecoma-orange-jubilee");
    const slipper = plants.find((plant) => plant.id === "slipper-plant");
    expect(tecoma?.scientificName).toContain("NC State");
    expect(tecoma?.scientificName).toContain("formerly Tecoma alata");
    expect(slipper?.scientificName).toContain("renamed");
    expect(slipper?.otherNames.join(" ")).toContain("devil's shoe");
    expect(slipper?.otherNames.join(" ")).toContain("little rooster");
  });

  it("finds a prefix of a real name, including a taxon hidden in the scientific name", () => {
    expect(ids("red").sort()).toEqual(["autumn-sage", "baja-fairy-duster", "lantana", "red-bird-of-paradise", "red-yucca"]);
    expect(ids("yucca")).toEqual(["beaked-yucca", "red-yucca"]);
    expect(ids("hesper")).toEqual(["red-yucca"]);
    expect(ids("lady")).toEqual(["slipper-plant"]);
    expect(ids("hummingbird")).toEqual(["red-yucca"]);
    expect(ids("datura")).toEqual(["sacred-datura"]);
    expect(ids("pedilanthus")).toEqual(["slipper-plant"]);
    expect(ids("alata")).toEqual(["tecoma-orange-jubilee"]);
    const yucca = plants.find((plant) => plant.id === "red-yucca");
    const nameBlob = [yucca?.commonName, yucca?.scientificName, ...(yucca?.otherNames ?? [])].join(" ").toLowerCase();
    expect(nameBlob).toContain("hummingbird");
  });

  it("returns Hesperaloe only when that word is in a name", () => {
    const hits = searchPlants(plants, "Hesperaloe");
    expect(hits.map((plant) => plant.id)).toEqual(["red-yucca"]);
    for (const plant of hits) {
      const names = [plant.commonName, plant.scientificName ?? "", ...plant.otherNames].join(" ").toLowerCase();
      expect(names).toContain("hesperaloe");
    }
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

  it("folds accents so a plain query matches an accented name", () => {
    const plant = {
      id: "jose",
      commonName: "José",
      otherNames: [],
      scientificName: "Yucca gloriosa",
      habits: [],
      native: false,
      nativeLabel: "Planted",
      dailyFacts: [],
      funFacts: [],
      edible: false,
      attractsWildlife: false,
      lookCloser: [],
      photos: [],
      locations: [],
      sections: [],
      sources: [],
    } satisfies PlantView;
    expect(searchPlants([plant], "jose").map((item) => item.id)).toEqual(["jose"]);
  });

  it("returns nothing for the non-name words from the search audit", () => {
    const noise = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "searchNoise.txt"), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    expect(noise).toHaveLength(88);
    // Synonyms inside the scientific name, or a trailing s/es on a real name word.
    const named: Record<string, string[]> = {
      alata: ["tecoma-orange-jubilee"],
      birds: ["mexican-bird-of-paradise", "red-bird-of-paradise"],
      euphorbias: ["resin-spurge", "slipper-plant"],
      fences: ["red-bird-of-paradise"],
      flowers: ["red-bird-of-paradise", "slipper-plant"],
      fulva: ["tecoma-orange-jubilee"],
      guarume: ["tecoma-orange-jubilee"],
      hummingbirds: ["red-yucca"],
      lantanas: ["lantana"],
      macrocarpus: ["slipper-plant"],
      mexicana: ["mexican-bird-of-paradise"],
      pedilanthus: ["slipper-plant"],
      plants: ["slipper-plant"],
      shrubs: ["lantana"],
      thorns: ["sacred-datura"],
      yuccas: ["beaked-yucca", "red-yucca"],
    };
    const misses = noise.filter((word) => !(word in named) && ids(word).length > 0);
    expect(misses).toEqual([]);
    for (const [word, expected] of Object.entries(named)) {
      expect(ids(word).sort()).toEqual([...expected].sort());
    }
  });

  it("matches names only, not the description or other sections", () => {
    expect(ids("leaflets")).toEqual([]);
    expect(ids("toothed leaflets")).toEqual([]);
    expect(ids("plebeian sphinx")).toEqual([]);
    expect(ids("ocotillo").length).toBeGreaterThan(0);
  });
});
