import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { OFFLINE_WHERE, offlineWhereState } from "@/components/offlineWhere";

describe("see where while the map is offline", () => {
  it("hides the pin card and says the map needs internet", () => {
    expect(offlineWhereState({ mapAvailable: false, plantName: "Orange Jubilee (Orange Bells)" })).toEqual({
      showPlantCard: false,
      heading: OFFLINE_WHERE,
    });
    expect(OFFLINE_WHERE).toBe("Map needs internet to show where this plant is");
    expect(offlineWhereState({ mapAvailable: true, plantName: "Orange Jubilee (Orange Bells)" }).showPlantCard).toBe(
      true,
    );
    expect(offlineWhereState({ mapAvailable: false, plantName: null })).toEqual({
      showPlantCard: false,
      heading: null,
    });
  });

  it("does not render the pin card over the offline message", () => {
    const source = readFileSync(join(process.cwd(), "src/app/(tabs)/map.tsx"), "utf8");
    expect(source).toContain("offlineWhereState");
    expect(source).toContain("showPlantCard");
    expect(source).not.toMatch(/\{selected \? \(/);
  });
});
