import { describe, expect, it } from "vitest";

import { mapAnnouncement, plantCount } from "@/components/mapAnnouncement";

describe("map announcement", () => {
  it("tells a screen reader how many plants are on the map", () => {
    expect(mapAnnouncement(7, { list: true })).toBe(
      "Map of 7 plants. Use Show list to hear each plant.",
    );
    expect(mapAnnouncement(1)).toBe("Map of 1 plant.");
    expect(mapAnnouncement(0)).toBe("Map of 0 plants.");
  });

  it("counts a plant once when it has several spots", () => {
    expect(plantCount(["lantana", "lantana", "ocotillo"])).toBe(2);
  });
});
