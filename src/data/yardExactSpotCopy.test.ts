import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { adaptCatalog } from "@/data/adaptPlant";
import {
  PRIVATE_YARD_LABEL,
  plantShowsPrivateYard,
  privateYardPinName,
} from "@/data/yardExactSpotCopy";
import catalog from "../../catalog/plants.json";

describe("private yard label", () => {
  it("uses one label for a yard pin and card, and the bundled plants are not yards", () => {
    expect(PRIVATE_YARD_LABEL).toBe("🏡 Private yard · Please view from the path");
    expect(privateYardPinName("Ocotillo", false)).toBe("Ocotillo");
    expect(privateYardPinName("Ocotillo", true)).toBe(`Ocotillo\n${PRIVATE_YARD_LABEL}`);

    const bundled = adaptCatalog(catalog);
    expect(bundled).toHaveLength(7);
    expect(bundled.every((plant) => plant.locations.every((spot) => spot.privateYard === false))).toBe(true);

    const fixture = adaptCatalog([
      {
        id: "yard-plant",
        common_name: "Yard Plant",
        locations: [
          { lat: 31.2, lon: -110.2, private_yard: true, pathName: "A private drive" },
          { lat: 31.3, lon: -110.3 },
        ],
      },
    ]);
    const spots = fixture[0]?.locations ?? [];
    expect(spots[0]).toMatchObject({ privateYard: true, pathName: "A private drive" });
    expect(spots[1]?.privateYard).toBe(false);
    expect(plantShowsPrivateYard(spots)).toBe(true);
    expect(privateYardPinName("Yard Plant", spots[0]?.privateYard)).toContain(PRIVATE_YARD_LABEL);
    expect(privateYardPinName("Yard Plant", spots[1]?.privateYard)).toBe("Yard Plant");

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(map).toContain("PRIVATE_YARD_LABEL");
    expect(map).toContain("privateYardPinName");
    expect(detail).toContain("PRIVATE_YARD_LABEL");
    expect(detail).toContain("privateYardPinName");
  });
});
