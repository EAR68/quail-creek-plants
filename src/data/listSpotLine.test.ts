import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { distanceLabel } from "@/data/distance";
import { listSpotLine } from "@/data/listSpotLine";
import { loggedSpotCount, seeAllBanner } from "@/data/plantSpots";
import { spotBannerCopy } from "@/data/spotGroups";

const away = "0.3 mi away";

describe("list spot count", () => {
  it("formats 0, 1, and many spots with and without a distance", () => {
    expect(listSpotLine(away, 4)).toEqual({
      text: "0.3\u00A0mi\u00A0away · 4\u00A0spots",
      accessibilityLabel: "0.3 miles away, 4 spots",
    });
    expect(listSpotLine(away, 1)).toEqual({
      text: "0.3\u00A0mi\u00A0away · 1\u00A0spot",
      accessibilityLabel: "0.3 miles away, 1 spot",
    });
    expect(listSpotLine(undefined, 4)).toEqual({
      text: "4\u00A0spots",
      accessibilityLabel: "4 spots",
    });
    expect(listSpotLine(undefined, 1)).toEqual({
      text: "1\u00A0spot",
      accessibilityLabel: "1 spot",
    });
    expect(listSpotLine(away, 0)).toEqual({
      text: "0.3\u00A0mi\u00A0away",
      accessibilityLabel: "0.3 miles away",
    });
    expect(listSpotLine(undefined, 0)).toEqual({ text: null, accessibilityLabel: null });
    expect(listSpotLine("120 ft away", 2).accessibilityLabel).toBe("120 feet away, 2 spots");
    const shown = listSpotLine(away, 4).text ?? "";
    expect(shown).not.toContain("(s)");
    expect(shown.split("·").map((part) => part.trim())).toEqual(["0.3\u00A0mi\u00A0away", "4\u00A0spots"]);
  });

  it("uses the same logged-spot count as the map banner", () => {
    const locations = [
      { status: "approved" },
      { status: "approved" },
      { status: "approved" },
      { status: "approved" },
      { status: "pending" },
    ];
    const count = loggedSpotCount(locations);
    expect(count).toBe(4);
    expect(seeAllBanner(count, "Ocotillo")).toBe("Showing all 4 Ocotillo spots");
    expect(spotBannerCopy(count, "Ocotillo", null)).toBe("Showing all 4 Ocotillo spots");
    expect(listSpotLine(distanceLabel(0.3 * 1609.344), count).text).toBe("0.3\u00A0mi\u00A0away · 4\u00A0spots");
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const row = readFileSync("src/components/PlantRow.tsx", "utf8");
    expect(map).toContain("loggedSpotCount");
    expect(row).toContain("loggedSpotCount");
    expect(row).toContain("listSpotLine");
    for (const screen of ["src/app/(tabs)/index.tsx", "src/app/(tabs)/browse.tsx", "src/app/(tabs)/favorites.tsx"]) {
      expect(readFileSync(screen, "utf8")).toContain("<PlantRow");
    }
  });
});
