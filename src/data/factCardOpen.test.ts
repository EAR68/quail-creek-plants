import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import { dailyFactEntries, factOfTheDay, nextFactOffset } from "@/data/dailyFact";
import { plantNamedOnCard } from "@/data/factCardOpen";
import type { PlantView } from "@/data/types";
import catalog from "../../catalog/plants.json";

const bundled = adaptCatalog(catalog);

function bare(partial: Partial<PlantView> & Pick<PlantView, "id" | "commonName">): PlantView {
  return {
    otherNames: [],
    habits: [],
    native: false,
    nativeLabel: "Planted",
    funFacts: [],
    dailyFacts: partial.dailyFacts ?? ["One fact."],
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

describe("fact card opens the plant it names", () => {
  it("does not substitute a saved plant when the fact id is missing or disagrees", () => {
    const date = new Date("2026-10-25T19:00:00.000Z");
    const staging = [
      bare({
        id: "uuid-jubilee",
        commonName: "Orange Jubilee (Orange Bells)",
        dailyFacts: ["The blooms are tubular."],
      }),
      bare({
        id: "uuid-lantana",
        commonName: "Lantana",
        dailyFacts: ["One cluster can show several colors."],
      }),
    ];
    const saved = [
      bare({ id: "lantana", commonName: "Lantana", dailyFacts: ["One cluster can show several colors."] }),
      bare({
        id: "orange-bells",
        commonName: "Orange Bells",
        dailyFacts: ["A shorter, similar name."],
      }),
      bare({
        id: "tecoma-orange-jubilee",
        commonName: "Orange Jubilee (Orange Bells)",
        dailyFacts: ["The blooms are tubular."],
      }),
    ];
    const shown = factOfTheDay(staging, date, 0);
    const rotated = factOfTheDay(staging, date, nextFactOffset(0, dailyFactEntries(staging).length));
    expect(shown?.commonName).toBe("Orange Jubilee (Orange Bells)");
    expect(shown?.plantId).toBe("uuid-jubilee");
    expect(rotated?.commonName).toBe("Lantana");
    expect(rotated?.plantId).toBe("uuid-lantana");

    expect(
      plantNamedOnCard(
        { plantId: shown?.plantId ?? "", commonName: shown?.commonName ?? "" },
        saved,
      ),
    ).toBeUndefined();

    const rotatedIdAgainstSaved = plantNamedOnCard(
      { plantId: "lantana", commonName: shown?.commonName ?? "" },
      saved,
    );
    expect(rotatedIdAgainstSaved).toBeUndefined();
    expect(plantNamedOnCard({ plantId: "missing", commonName: "Orange Jubilee (Orange Bells)" }, saved)).toBeUndefined();
    expect(plantNamedOnCard({ plantId: "missing", commonName: "Lantana" }, saved)).toBeUndefined();
    expect(plantNamedOnCard({ plantId: "missing", commonName: "" }, saved)).toBeUndefined();
  });

  it("keeps today's bundled fact on Bottlebrush, with its second fact as the next fact", () => {
    const date = new Date("2026-10-25T19:00:00.000Z");
    const shown = factOfTheDay(bundled, date, 0);
    const rotated = factOfTheDay(bundled, date, nextFactOffset(0, dailyFactEntries(bundled).length));
    expect(shown?.plantId).toBe("bottlebrush");
    expect(shown?.commonName).toBe("Bottlebrush");
    expect(shown?.text).toBe(
      "Bottlebrush flowers are mostly long red stamens, which is what makes them look like a brush.",
    );
    expect(rotated?.plantId).toBe("bottlebrush");
    expect(rotated?.commonName).toBe("Bottlebrush");
    expect(rotated?.text).toBe(
      "Bottlebrush is from Australia and is safe for dogs and cats, according to the ASPCA.",
    );
  });
});
