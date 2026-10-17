import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import { loadSearchExamples, queryFromExampleChip } from "@/data/searchExamples";
import { withPreviewTags } from "@/data/searchFixture";
import {
  groupPlantSearch,
  matchLine,
  noMatchCopy,
  PLANT_NAMES_HEADING,
  searchPlants,
} from "@/data/searchPlants";
import type { PlantView, SearchTag } from "@/data/types";
import catalog from "../../catalog/plants.json";
import searchExamples from "../../catalog/search_examples.json";

const plants = adaptCatalog(catalog);
const preview = withPreviewTags(plants);

function plant(partial: {
  id: string;
  commonName: string;
  otherNames?: string[];
  scientificName?: string;
  description?: string;
  wildlife?: string;
  searchTags?: SearchTag[];
}): PlantView {
  return {
    id: partial.id,
    commonName: partial.commonName,
    otherNames: partial.otherNames ?? [],
    scientificName: partial.scientificName,
    habits: [],
    native: false,
    nativeLabel: "Planted",
    dailyFacts: [],
    funFacts: [],
    edible: false,
    attractsWildlife: false,
    description: partial.description,
    wildlife: partial.wildlife,
    lookCloser: [],
    photos: [],
    locations: [],
    sections: [],
    sources: [],
    searchTags: partial.searchTags,
  };
}

describe("grouped plant search", () => {
  it("keeps name matches in the names group and out of the tag group", () => {
    const red = plant({
      id: "red-sage",
      commonName: "Red Sage",
      searchTags: [{ label: "red flowers", kind: "are", terms: ["red", "scarlet"] }],
    });
    const tagged = plant({
      id: "penstemon",
      commonName: "Penstemon",
      description: "A red flower that hummingbirds visit.",
      searchTags: [{ label: "red flowers", kind: "are", terms: ["red", "scarlet"] }],
    });
    const grouped = groupPlantSearch([red, tagged], "red");
    expect(grouped.names.map((item) => item.id)).toEqual(["red-sage"]);
    expect(grouped.tags.map((item) => item.plant.id)).toEqual(["penstemon"]);
    expect(grouped.tags[0]?.labels).toEqual(["red flowers"]);
    expect(matchLine(grouped.tags[0]?.labels ?? [])).toBe("Matches: red flowers");
    expect(PLANT_NAMES_HEADING).toBe("Plant names");
  });

  it("names the tag group from the kind of every match", () => {
    const attract = plant({
      id: "ocotillo",
      commonName: "Ocotillo",
      searchTags: [{ label: "hummingbirds", kind: "attract", terms: ["hummingbird"] }],
    });
    const are = plant({
      id: "sage",
      commonName: "Sage",
      searchTags: [{ label: "purple flowers", kind: "are", terms: ["purple"] }],
    });
    const both = plant({
      id: "mixed",
      commonName: "Mixed",
      searchTags: [
        { label: "purple flowers", kind: "are", terms: ["birds"] },
        { label: "birds", kind: "attract", terms: ["bird"] },
      ],
    });
    expect(groupPlantSearch([attract], "hummingbirds").tagHeading).toBe("Plants that attract hummingbirds");
    expect(groupPlantSearch([are], "purple").tagHeading).toBe("Plants that are purple");
    expect(groupPlantSearch([both], "birds").tagHeading).toBe("Plants that match");
    expect(groupPlantSearch([attract], "pineapple").tagHeading).toBeNull();
  });

  it("matches a tag by word prefix, including a trailing s or es", () => {
    const tagged = plant({
      id: "sage",
      commonName: "Sage",
      searchTags: [{ label: "purple flowers", kind: "are", terms: ["purple", "violet"] }],
    });
    expect(groupPlantSearch([tagged], "purp").tags.map((item) => item.plant.id)).toEqual(["sage"]);
    expect(groupPlantSearch([tagged], "violets").tags.map((item) => item.plant.id)).toEqual(["sage"]);
    expect(groupPlantSearch([tagged], "flowers").tags.map((item) => item.plant.id)).toEqual(["sage"]);
    expect(groupPlantSearch([tagged], "purpleish")).toEqual({ names: [], tags: [], tagHeading: null });
    expect(groupPlantSearch([tagged], "ant")).toEqual({ names: [], tags: [], tagHeading: null });
  });

  it("requires every query word to match the same tag", () => {
    const tagged = plant({
      id: "sage",
      commonName: "Sage",
      searchTags: [
        { label: "purple flowers", kind: "are", terms: ["purple"] },
        { label: "hummingbirds", kind: "attract", terms: ["hummingbird"] },
      ],
    });
    expect(groupPlantSearch([tagged], "purple hummingbird").tags).toEqual([]);
    const hit = groupPlantSearch([tagged], "purple flowers");
    expect(hit.tags.map((item) => item.labels)).toEqual([["purple flowers"]]);
  });

  it("does not search descriptions, notes, or wildlife text", () => {
    const tagged = plant({
      id: "sage",
      commonName: "Sage",
      description: "Butterflies cover the purple flowers.",
      wildlife: "Hummingbirds drink from it.",
      searchTags: [{ label: "spines", kind: "are", terms: ["spine"] }],
    });
    expect(groupPlantSearch([tagged], "butterflies")).toEqual({ names: [], tags: [], tagHeading: null });
    expect(groupPlantSearch([tagged], "hummingbirds")).toEqual({ names: [], tags: [], tagHeading: null });
    expect(searchPlants([tagged], "butterflies")).toEqual([]);
  });

  it("joins every matching tag label on the row", () => {
    const tagged = plant({
      id: "sage",
      commonName: "Sage",
      searchTags: [
        { label: "purple flowers", kind: "are", terms: ["purple"] },
        { label: "lavender blooms", kind: "are", terms: ["purple", "lavender"] },
      ],
    });
    const hit = groupPlantSearch([tagged], "purple");
    expect(matchLine(hit.tags[0]?.labels ?? [])).toBe("Matches: purple flowers, lavender blooms");
    expect(hit.tagHeading).toBe("Plants that are purple");
  });

  it("uses the typed query in the empty-state sentence", () => {
    expect(noMatchCopy("xyz")).toBe("No plants match “xyz”");
    expect(noMatchCopy("  purple  ")).toBe("No plants match “purple”");
  });

  it("fills the search box from an example chip", () => {
    expect(queryFromExampleChip("  purple ")).toBe("purple");
    const next = groupPlantSearch(preview, queryFromExampleChip("purple"));
    expect(next.names).toEqual([]);
    expect(next.tags.map((item) => item.plant.id)).toEqual(["lantana"]);
    expect(next.tagHeading).toBe("Plants that are purple");
  });

  it("keeps the real catalog on names only", () => {
    expect(loadSearchExamples(searchExamples)).toEqual([]);
    const grouped = groupPlantSearch(plants, "red");
    expect(grouped.names.map((item) => item.id)).toEqual(searchPlants(plants, "red").map((item) => item.id));
    expect(grouped.tags).toEqual([]);
    expect(grouped.tagHeading).toBeNull();
  });

  it("lets a noise word land in the tag group only when the fixture tags it", () => {
    const noise = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "searchNoise.txt"), "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const named: Record<string, string[]> = {
      alata: ["tecoma-orange-jubilee"],
      birds: ["red-bird-of-paradise"],
      euphorbias: ["slipper-plant"],
      fences: ["red-bird-of-paradise"],
      flowers: ["red-bird-of-paradise", "slipper-plant"],
      fulva: ["tecoma-orange-jubilee"],
      guarume: ["tecoma-orange-jubilee"],
      hummingbirds: ["red-yucca"],
      lantanas: ["lantana"],
      macrocarpus: ["slipper-plant"],
      pedilanthus: ["slipper-plant"],
      plants: ["slipper-plant"],
      shrubs: ["lantana"],
      thorns: ["sacred-datura"],
      yuccas: ["red-yucca"],
    };
    // flowers is already a name hit. The fixture label "purple flowers" also puts Lantana in the tag group.
    // hummingbirds names Red Yucca, and the ocotillo fixture tag is attract / hummingbird.
    // butterflies and butterfly are not names; the sacred datura fixture tag is the only hit.
    // "but" is a real prefix of that tag's word "butterfly", so it lands in the tag group too.
    const tagged: Record<string, string[]> = {
      but: ["sacred-datura"],
      butterflies: ["sacred-datura"],
      butterfly: ["sacred-datura"],
      flowers: ["lantana"],
      hummingbirds: ["ocotillo"],
    };
    for (const word of noise) {
      const grouped = groupPlantSearch(preview, word);
      const nameIds = grouped.names.map((item) => item.id).sort();
      const tagIds = grouped.tags.map((item) => item.plant.id).sort();
      expect(nameIds.filter((id) => tagIds.includes(id))).toEqual([]);
      expect(nameIds).toEqual([...(named[word] ?? [])].sort());
      expect(tagIds).toEqual([...(tagged[word] ?? [])].sort());
    }
  });
});
