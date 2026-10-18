import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import {
  dailyFactEntries,
  dailyFactIndex,
  factOfTheDay,
  firstSentence,
  nextFactOffset,
} from "@/data/dailyFact";
import type { PlantView } from "@/data/types";
import catalog from "../../catalog/plants.json";

const plants = adaptCatalog(catalog);

function bare(partial: Partial<PlantView> & Pick<PlantView, "id" | "commonName">): PlantView {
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

describe("fact of the day", () => {
  it("picks the same fact for the same date", () => {
    const morning = new Date(2026, 9, 17, 7, 5);
    const evening = new Date(2026, 9, 17, 21, 40);
    const nextDay = new Date(2026, 9, 18, 7, 0);
    const first = factOfTheDay(plants, morning);
    expect(first?.text).toBe(factOfTheDay(plants, evening)?.text);
    expect(first?.plantId).toBe(factOfTheDay(plants, evening)?.plantId);
    expect(factOfTheDay(plants, nextDay)?.text).not.toBe(first?.text);
    expect(dailyFactIndex(5, morning)).toBe(dailyFactIndex(5, evening));
  });

  it("offers a different fact and never repeats the one on screen", () => {
    const date = new Date(2026, 9, 17, 12, 0);
    const count = dailyFactEntries(plants).length;
    expect(count).toBeGreaterThan(1);
    const current = factOfTheDay(plants, date, 0);
    const another = factOfTheDay(plants, date, nextFactOffset(0, count));
    expect(another?.text).not.toBe(current?.text);
    expect(dailyFactIndex(count, date, 1)).not.toBe(dailyFactIndex(count, date, 0));
  });

  it("falls back to the first sentence of the summary", () => {
    const plant = bare({
      id: "plain",
      commonName: "Plain",
      summary: "The stems stay green all year. Flowers come later.",
    });
    const fact = factOfTheDay([plant], new Date(2026, 4, 2));
    expect(fact?.fromSummary).toBe(true);
    expect(fact?.text).toBe("The stems stay green all year.");
    expect(firstSentence("One line only")).toBe("One line only");
  });
});
