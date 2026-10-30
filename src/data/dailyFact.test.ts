import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import {
  dailyFactEntries,
  dailyFactIndex,
  factDayKey,
  factOfTheDay,
  firstSentence,
  nextFactOffset,
  stableFactOfTheDay,
} from "@/data/dailyFact";
import { homeScreenModel } from "@/data/homeScreen";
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
    const morning = new Date("2026-10-17T15:00:00.000Z");
    const evening = new Date("2026-10-18T04:00:00.000Z");
    const nextDay = new Date("2026-10-18T16:00:00.000Z");
    const first = factOfTheDay(plants, morning);
    expect(first?.text).toBe(factOfTheDay(plants, evening)?.text);
    expect(first?.plantId).toBe(factOfTheDay(plants, evening)?.plantId);
    expect(factOfTheDay(plants, nextDay)?.text).not.toBe(first?.text);
    expect(dailyFactIndex(5, morning)).toBe(dailyFactIndex(5, evening));
  });

  it("offers a different fact and never repeats the one on screen", () => {
    const date = new Date("2026-10-17T19:00:00.000Z");
    const count = dailyFactEntries(plants).length;
    expect(count).toBeGreaterThan(1);
    const current = factOfTheDay(plants, date, 0);
    const another = factOfTheDay(plants, date, nextFactOffset(0, count));
    expect(another?.text).not.toBe(current?.text);
    expect(dailyFactIndex(count, date, 1)).not.toBe(dailyFactIndex(count, date, 0));
  });

  it("uses the America/Phoenix day for the shipped list, before and after the catalog settles", () => {
    const afterMidnightUtc = new Date("2026-10-26T02:00:00.000Z");
    expect(factDayKey(afterMidnightUtc)).toBe("2026-10-25");
    const shown = stableFactOfTheDay(afterMidnightUtc);
    expect(shown?.plantId).toBe("tecoma-orange-jubilee");
    expect(shown?.commonName).toBe("Orange Jubilee (Orange Bells)");
    expect(shown?.text).toBe(
      "It's a caterpillar food plant for the plebeian sphinx moth. Hummingbirds and butterflies come for the nectar.",
    );
    const otherList = plants.map((plant) => ({ ...plant, dailyFacts: [`A different fact about ${plant.commonName}.`] }));
    expect(factOfTheDay(otherList, afterMidnightUtc)?.plantId).not.toBe(shown?.plantId);
    const hidden = homeScreenModel({
      catalogReady: false,
      plants: otherList,
      listReady: false,
      origin: null,
      date: afterMidnightUtc,
    });
    const settled = homeScreenModel({
      catalogReady: true,
      plants: otherList,
      listReady: true,
      origin: null,
      date: afterMidnightUtc,
    });
    expect(hidden.fact?.text).toBe(shown?.text);
    expect(settled.fact?.text).toBe(shown?.text);
    expect(settled.fact?.plantId).toBe("tecoma-orange-jubilee");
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
