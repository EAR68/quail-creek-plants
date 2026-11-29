import { describe, expect, it } from "vitest";

import {
  adaptCatalog,
  categoryFromCatalog,
  deriveNative,
  habitsFromLifeCycleType,
} from "@/data/adaptPlant";
import { plantOfTheDay } from "@/data/plantOfTheDay";
import type { PlantView } from "@/data/types";
import catalog from "../../catalog/plants.json";

const plants = adaptCatalog(catalog);

function stringsIn(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsIn(item, found));
  else if (value && typeof value === "object") {
    Object.values(value).forEach((item) => stringsIn(item, found));
  }
  return found;
}

describe("catalog adapter", () => {
  it("uses the first catalog photo as the hero", () => {
    const datura = plants.find((plant) => plant.id === "sacred-datura");
    expect(datura?.photos.map((photo) => photo.file)).toEqual([
      "sacred-datura_2_flower.jpg",
      "sacred-datura_1_habit.jpg",
      "sacred-datura_3_leaf.jpg",
    ]);
    expect(datura?.commonName).toBe("Desert Thorn-apple");
    expect(datura?.photos[0]).toEqual({
      file: "sacred-datura_2_flower.jpg",
      caption: "Desert Thorn-apple: a close look at the flowers",
      locationId: "sacred-datura-1",
    });
  });

  it("loads every plant in the draft catalog", () => {
    expect(plants.map((plant) => plant.id).sort()).toEqual([
      "autumn-sage",
      "baja-fairy-duster",
      "beaked-yucca",
      "blue-grama",
      "bottlebrush",
      "buffelgrass",
      "chain-fruit-cholla",
      "creosote-bush",
      "date-palm",
      "desert-broom",
      "desert-ironwood",
      "elephant-bush",
      "engelmann-prickly-pear",
      "fishhook-barrel",
      "hopbush",
      "jojoba",
      "juniper",
      "lantana",
      "live-oak",
      "mediterranean-fan-palm",
      "mexican-bird-of-paradise",
      "mexican-fan-palm",
      "mulga",
      "ocotillo",
      "olive",
      "palo-verde",
      "parrys-agave",
      "pencil-cholla",
      "pink-muhly",
      "purple-leaf-plum",
      "red-bird-of-paradise",
      "red-yucca",
      "resin-spurge",
      "rosemary",
      "sacred-datura",
      "saguaro",
      "santa-rita-prickly-pear",
      "slipper-plant",
      "tecoma-orange-jubilee",
      "texas-ebony",
      "texas-olive",
      "texas-sage",
      "threadleaf-groundsel",
      "velvet-mesquite",
    ]);
  });

  it("never shows an empty field or an unsourced placeholder", () => {
    const text = stringsIn(plants).join("\n");
    expect(text).not.toMatch(/No reliable source found/i);
    expect(text).not.toMatch(/\(on typical lifespan\)/);
    expect(text).not.toMatch(/\(on edibility\)/);
    for (const plant of plants) {
      expect(plant.commonName.trim().length).toBeGreaterThan(0);
      for (const section of plant.sections) {
        expect(section.body.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("maps category, native, locations, and caution for the draft plants", () => {
    const byId = Object.fromEntries(plants.map((plant) => [plant.id, plant]));

    expect(byId["tecoma-orange-jubilee"]).toMatchObject({
      category: "Shrub",
      native: false,
      nativeLabel: "Planted",
    });
    expect(byId["tecoma-orange-jubilee"].caution?.summary).toMatch(/No spines/i);
    expect(byId["tecoma-orange-jubilee"].lifeCycle).toMatch(/perennial/i);
    expect(byId["tecoma-orange-jubilee"].habits).toEqual(["perennial", "evergreen"]);
    expect(byId["tecoma-orange-jubilee"].locations[0]?.pathName).toBe("North Oak Hill Lane");
    expect(byId["tecoma-orange-jubilee"].photos[0]?.file).toBe("orange-jubilee_1_shrub.jpg");
    expect(byId["tecoma-orange-jubilee"].dailyFacts.length).toBeGreaterThan(0);
    for (const plant of plants) {
      for (const fact of plant.dailyFacts) {
        expect(fact.length).toBeLessThanOrEqual(140);
      }
    }
    expect(byId["tecoma-orange-jubilee"].lookCloser.length).toBeGreaterThan(0);
    expect(byId["slipper-plant"]).toMatchObject({
      category: "Cactus/Succulent",
      native: false,
    });
    expect(byId["slipper-plant"].caution?.level).toBe("caution");
    expect(byId["lantana"].caution?.level).toBe("caution");
    expect(byId["red-bird-of-paradise"].category).toBe("Shrub");
    expect(byId["red-bird-of-paradise"].caution?.level).toBe("caution");
    expect(byId["red-yucca"]).toMatchObject({
      category: "Cactus/Succulent",
      native: false,
    });
    expect(byId["red-yucca"].caution?.summary).toMatch(/Toxicity unknown/i);
    expect(byId["ocotillo"]).toMatchObject({ category: "Shrub", native: true });
    expect(byId["ocotillo"].caution?.summary).toMatch(/spines/i);
    expect(byId["sacred-datura"]).toMatchObject({
      category: "Wildflower/Ornamental",
      commonName: "Desert Thorn-apple",
      native: true,
    });
    expect(byId["sacred-datura"].caution?.level).toBe("danger");

    for (const plant of plants) {
      expect(plant.locations.length).toBeGreaterThan(0);
      for (const location of plant.locations) {
        expect(location.latitude).toBeGreaterThan(31);
        expect(location.longitude).toBeLessThan(-110);
      }
      expect(plant.photos.length).toBeGreaterThan(0);
    }
  });

  it("keeps useful words when a field also says a source was missing", () => {
    const jubilee = plants.find((plant) => plant.id === "tecoma-orange-jubilee");
    const eating = jubilee?.sections.find((section) => section.id === "edibility");
    expect(eating?.body).toMatch(/don't eat it/i);
    const yucca = plants.find((plant) => plant.id === "red-yucca");
    const life = yucca?.sections.find((section) => section.id === "life");
    expect(life?.body).toMatch(/succulent/i);
  });

  it("P2-06 keeps coral-red on one line with a non-breaking hyphen", () => {
    const yucca = plants.find((plant) => plant.id === "red-yucca");
    const season = yucca?.sections.find((section) => section.id === "season");
    const shown = [yucca?.summary, season?.body, ...(yucca?.lookCloser.map((item) => item.prompt) ?? [])].join("\n");
    expect(shown).toContain("coral\u2011red");
    expect(shown).not.toContain("coral-red");
    expect(shown).toContain("long\u2011lived");
    expect(shown).not.toContain("long-lived");
    expect(shown).toMatch(/March to July/);
  });

  it("reads category, life cycle, and native status from catalog fields", () => {
    expect(deriveNative("Native. Common across the Sonoran Desert.")).toBe(true);
    expect(deriveNative("Native to Arizona and the Sonoran Desert.")).toBe(true);
    expect(deriveNative("Planted, not native. A garden selection.")).toBe(false);
    expect(deriveNative("Planted in Arizona, not native here.")).toBe(false);

    expect(categoryFromCatalog("cactus/succulent")).toBe("Cactus/Succulent");
    expect(categoryFromCatalog("wildflower/ornamental")).toBe("Wildflower/Ornamental");
    expect(categoryFromCatalog("wildflower")).toBe("Wildflower/Ornamental");
    expect(categoryFromCatalog("tree")).toBe("Tree");
    expect(categoryFromCatalog("No reliable source found.")).toBeUndefined();

    expect(habitsFromLifeCycleType("perennial, drought-deciduous (leafs out after rain)")).toEqual([
      "perennial",
      "deciduous",
    ]);
    expect(habitsFromLifeCycleType("perennial, evergreen to semi-evergreen")).toEqual([
      "perennial",
      "evergreen",
    ]);
    expect(
      habitsFromLifeCycleType("A woody perennial shrub (grown as an annual in cold places)"),
    ).toEqual(["perennial"]);

    const notACactus = adaptCatalog([
      {
        id: "not-cactus",
        common_name: "Not a cactus",
        category: "shrub",
        description: "It looks like a cactus but isn't one.",
        life_cycle: "A succulent with grass-like leaves.",
      },
    ]);
    expect(notACactus[0]?.category).toBe("Shrub");
  });

  it("drops blank records and bad locations", () => {
    const adapted = adaptCatalog([
      { common_name: "Missing id" },
      {
        id: "sample",
        common_name: "Sample Tree",
        category: "tree",
        scientific_name: "No reliable source found.",
        native_status: "Native to Arizona.",
        life_cycle_type: "perennial, deciduous",
        life_cycle: "A small tree.",
        description: "",
        caution: "No reliable source found.",
        summary: "A small tree by the gate.",
        safety_notes: "No reliable source found.",
        fun_facts: ["No reliable source found.", "It smells like rain after a storm."],
        daily_facts: ["No reliable source found.", "It flowers after summer rain."],
        photos: [{ file: "sample_1_leaf.jpg", caption: "A leaf" }, { file: "" }, 12],
        look_closer: [
          { months: [10], prompt: "Look for yellow leaves." },
          { months: [13], prompt: "Skip this month." },
          { months: [4], prompt: "No reliable source found." },
        ],
        locations: [
          {
            lat: 31.89,
            lon: -110.94,
            note: "By the gate",
            date: "2026-10-10",
            pathName: "Oak Hill Lane",
            pathName_note: "Nearest named road. Not field-checked.",
          },
          { lat: "nope", lon: -110 },
          { lat: 31.8, lng: -110.9, note: "Wrong key" },
        ],
      },
    ]);

    expect(adapted).toHaveLength(1);
    const sample = adapted[0] as PlantView;
    expect(sample.category).toBe("Tree");
    expect(sample.native).toBe(true);
    expect(sample.scientificName).toBeUndefined();
    expect(sample.caution).toBeUndefined();
    expect(sample.summary).toMatch(/small tree/i);
    expect(sample.habits).toEqual(["perennial", "deciduous"]);
    expect(sample.funFacts).toEqual(["It smells like rain after a storm."]);
    expect(sample.dailyFacts).toEqual(["It flowers after summer rain."]);
    expect(sample.photos).toEqual([{ file: "sample_1_leaf.jpg", caption: "A leaf" }]);
    expect(sample.lookCloser).toEqual([{ months: [10], prompt: "Look for yellow leaves." }]);
    expect(sample.locations).toEqual([
      {
        latitude: 31.89,
        longitude: -110.94,
        privateYard: false,
        note: "By the gate",
        recordedOn: "October 10, 2026",
        pathName: "Oak Hill Lane",
        pathNameNote: "Nearest named road. Not field-checked.",
      },
    ]);
    expect(stringsIn(sample).join(" ")).not.toMatch(/No reliable source found/i);
  });

  it("picks the plant of the day from the date alone", () => {
    const morning = new Date(2026, 9, 16, 8, 15);
    const evening = new Date(2026, 9, 16, 21, 40);
    const nextDay = new Date(2026, 9, 17, 8, 0);
    const first = plantOfTheDay(plants, morning);
    expect(first?.id).toBe(plantOfTheDay(plants, evening)?.id);
    expect(plantOfTheDay(plants, nextDay)?.id).not.toBe(first?.id);
    expect(plants.some((plant) => plant.id === first?.id)).toBe(true);
    expect(plantOfTheDay([], morning)).toBeUndefined();
  });
});
