import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { measureText } from "@/components/measuredText";
import { bundledCatalog } from "@/services/catalogSource";
import {
  TAB_LABEL_FLOOR_PX,
  favoriteButtonWidth,
  homeListCardTier,
  homeTitleLines,
  homeTitleWidth,
  tabBarLayout,
  tabSlotWidth,
  unbreakablePieces,
  widestPiece,
  type ListCardTier,
  type TabTier,
} from "@/components/largeType";
import { theme } from "@/theme/theme";

const SCALES = [1, 1.3, 1.5, 2] as const;
const WIDTHS = [320, 390] as const;
const TAB_LABELS = ["Near Me", "Map", "Browse", "Favorites"] as const;

const titles = bundledCatalog.listPlants().map((plant) => plant.commonName);

/**
 * Tiers measured from Roboto (semibold 600 for titles, bold 700 for tabs)
 * at these sizes. Tier C is the four-tab bar at 320dp: "Favorites" at the
 * 18px floor is wider than the 64px slot.
 */
const HOME_TIERS: Record<string, ListCardTier> = {
  "320@1": "B",
  "320@1.3": "B",
  "320@1.5": "B",
  "320@2": "B",
  "390@1": "A",
  "390@1.3": "B",
  "390@1.5": "B",
  "390@2": "B",
};

const TAB_TIERS: Record<string, TabTier> = {
  "320@1": "C",
  "320@1.3": "C",
  "320@1.5": "C",
  "320@2": "C",
  "390@1": "A",
  "390@1.3": "B",
  "390@1.5": "B",
  "390@2": "B",
};

function runsMatch(source: string, lines: readonly string[]): void {
  expect(lines.flatMap((line) => unbreakablePieces(line))).toEqual(unbreakablePieces(source));
  for (const line of lines) {
    expect(line.length).toBeGreaterThan(0);
    expect(line).not.toMatch(/\s{2,}/);
  }
}

describe("large type tiers", () => {
  it("measures Roboto at the size the text is drawn", () => {
    expect(measureText("Creosote", 21, "semibold")).toBeCloseTo(85.34, 1);
    expect(measureText("Barbados)", 21, "semibold")).toBeCloseTo(97.14, 1);
    expect(measureText("Desert", 21, "semibold")).toBeCloseTo(62.2, 1);
    expect(measureText("Thorn-", 21, "semibold")).toBeCloseTo(63.52, 1);
    expect(measureText("Favorites", 16, "bold")).toBeCloseTo(66.38, 1);
    expect(measureText("Browse", 16, "bold")).toBeCloseTo(53.48, 1);
    expect(measureText("Favorites", 32, "bold")).toBeCloseTo(132.69, 1);
  });

  it("keeps home titles on whole words at every checked size", () => {
    expect(titles).toContain("Desert Thorn-apple");
    expect(titles).toContain("Creosote Bush");
    for (const width of WIDTHS) {
      for (const scale of SCALES) {
        const tier = homeListCardTier(width, scale, titles);
        expect(tier, `${width}@${scale}`).toBe(HOME_TIERS[`${width}@${scale}`]);
        const slot = homeTitleWidth(width, tier, scale);
        const size = theme.fontSize.title3 * scale;
        for (const title of titles) {
          const lines = homeTitleLines(title, width, scale, tier);
          runsMatch(title, lines);
          expect(lines.length).toBeLessThanOrEqual(tier === "A" ? 3 : 4);
          expect(widestPiece(title, size, "semibold")).toBeLessThanOrEqual(slot + 0.05);
          for (const line of lines) {
            expect(measureText(line, size, "semibold")).toBeLessThanOrEqual(slot + 0.5);
          }
        }
      }
    }
  });

  it("uses one tier for the whole screen and never shrinks the thumbnail", () => {
    expect(homeListCardTier(390, 1, ["Lantana", "Ocotillo"])).toBe("A");
    expect(homeListCardTier(390, 1, ["Lantana", "Creosote Bush"])).toBe("A");
    const beside = homeTitleWidth(390, "A", 1);
    const tooWide = "W".repeat(12);
    expect(measureText(tooWide, theme.fontSize.title3, "semibold")).toBeGreaterThan(beside);
    expect(homeListCardTier(390, 1, ["Lantana", tooWide])).toBe("B");
    expect(theme.size.listThumb).toBe(72);
    const withThumb = homeTitleWidth(320, "A", 1);
    const stacked = homeTitleWidth(320, "B", 1);
    expect(stacked - withThumb).toBeGreaterThanOrEqual(theme.size.listThumb);
    expect(favoriteButtonWidth(1)).toBe(theme.size.button);
  });

  it("keeps tab labels on one whole word and picks the measured tier", () => {
    for (const width of WIDTHS) {
      for (const scale of SCALES) {
        const layout = tabBarLayout(width, scale, TAB_LABELS);
        expect(layout.tier, `${width}@${scale}`).toBe(TAB_TIERS[`${width}@${scale}`]);
        expect(layout.fontSize).toBeGreaterThanOrEqual(Math.min(TAB_LABEL_FLOOR_PX, theme.fontSize.caption * scale));
        if (layout.tier === "B") {
          expect(layout.fontSize).toBeGreaterThanOrEqual(TAB_LABEL_FLOOR_PX);
          expect(layout.fontSize).toBeLessThan(theme.fontSize.caption * scale);
        }
        for (const label of TAB_LABELS) {
          expect(widestPiece(label, layout.fontSize, "bold")).toBeLessThanOrEqual(layout.slot + 0.05);
          expect(measureText(label, layout.fontSize, "bold")).toBeLessThanOrEqual(layout.slot + 0.05);
          runsMatch(label, [label]);
        }
        if (layout.tier === "A") {
          expect(layout.fontSize).toBeCloseTo(theme.fontSize.caption * scale, 5);
          expect(layout.rows).toBe(1);
        }
        if (layout.tier === "C") {
          expect(layout.rows).toBe(2);
          expect(layout.columns).toBe(2);
        }
      }
    }
  });

  it("covers three and four tabs at 320dp without going below the floor except by adding a row", () => {
    const four = tabBarLayout(320, 2, TAB_LABELS);
    const three = tabBarLayout(320, 2, ["Near Me", "Map", "Browse"]);
    expect(four.tier).toBe("C");
    expect(three.tier).toBe("B");
    expect(three.fontSize).toBeGreaterThanOrEqual(TAB_LABEL_FLOOR_PX);
    expect(tabSlotWidth(320, 4)).toBe(64);
    expect(measureText("Favorites", TAB_LABEL_FLOOR_PX, "bold")).toBeGreaterThan(tabSlotWidth(320, 4));
    expect(four.slot).toBe(tabSlotWidth(320, 2));
    expect(measureText("Favorites", four.fontSize, "bold")).toBeLessThanOrEqual(four.slot);
  });

  it("wires the measured tier into the home cards and the tab bar", () => {
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    const browse = readFileSync("src/app/(tabs)/browse.tsx", "utf8");
    const favorites = readFileSync("src/app/(tabs)/favorites.tsx", "utf8");
    const row = readFileSync("src/components/PlantRow.tsx", "utf8");
    const tabs = readFileSync("src/app/(tabs)/_layout.tsx", "utf8");
    const ui = readFileSync("src/components/ui.tsx", "utf8");
    expect(home).toContain("useListCardTier");
    expect(browse).toContain("useListCardTier");
    expect(favorites).toContain("useListCardTier");
    expect(home).toContain("tier={cardTier}");
    expect(row).toContain('textBreakStrategy: "simple"');
    expect(row).toContain('android_hyphenationFrequency: "none"');
    expect(row).toContain("aspectRatio: 16 / 9");
    expect(row).toContain("theme.size.listThumb");
    expect(row).not.toContain("numberOfLines");
    expect(tabs).toContain("useTabBarLayout");
    expect(tabs).toContain('textBreakStrategy="simple"');
    expect(tabs).toContain('android_hyphenationFrequency="none"');
    expect(tabs).toContain("allowFontScaling={false}");
    expect(tabs).toContain("minHeight: TAB_ROW_MIN_DP");
    expect(tabs).toContain("accessibilityLabel={label}");
    const favoriteAt = ui.indexOf("\n  favorite:");
    const favorite = ui.slice(favoriteAt, ui.indexOf("favoriteLarge:", favoriteAt));
    expect(favorite).toContain("borderWidth: 1.5");
    expect(favorite).toContain("paddingHorizontal: theme.space.xs");
    expect(favorite).toContain("minWidth: theme.size.button");
  });
});
