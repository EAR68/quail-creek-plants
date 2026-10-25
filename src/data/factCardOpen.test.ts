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
  it("uses the shown fact when staging ids and the saved catalog differ and the fact rotates", () => {
    const date = new Date(2026, 9, 25, 8, 0);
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

    const opened = plantNamedOnCard(
      { plantId: shown?.plantId ?? "", commonName: shown?.commonName ?? "" },
      saved,
    );
    expect(opened?.id).toBe("tecoma-orange-jubilee");
    expect(opened?.commonName).toBe("Orange Jubilee (Orange Bells)");

    const rotatedIdAgainstSaved = plantNamedOnCard(
      { plantId: "lantana", commonName: shown?.commonName ?? "" },
      saved,
    );
    expect(rotatedIdAgainstSaved?.id).toBe("tecoma-orange-jubilee");
    expect(rotatedIdAgainstSaved?.commonName).not.toBe("Lantana");
    expect(plantNamedOnCard({ plantId: "missing", commonName: "Orange" }, saved)).toBeUndefined();
    expect(plantNamedOnCard({ plantId: "missing", commonName: "" }, saved)).toBeUndefined();
  });

  it("keeps today's bundled fact on Orange Jubilee, with Lantana as the next fact", () => {
    const date = new Date(2026, 9, 25, 8, 0);
    const shown = factOfTheDay(bundled, date, 0);
    const rotated = factOfTheDay(bundled, date, nextFactOffset(0, dailyFactEntries(bundled).length));
    expect(shown?.plantId).toBe("tecoma-orange-jubilee");
    expect(shown?.commonName).toBe("Orange Jubilee (Orange Bells)");
    expect(rotated?.plantId).toBe("lantana");
    expect(rotated?.commonName).toBe("Lantana");
  });
});
