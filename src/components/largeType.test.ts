import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { measureText } from "@/components/measuredText";
import { bundledCatalog } from "@/services/catalogSource";
import {
  TAB_LABEL_FLOOR_PX,
  TAB_SLOT_PAD,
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
const TAB_LABELS = ["Near Me", "Map", "Browse", "Saved"] as const;

const titles = bundledCatalog.listPlants().map((plant) => plant.commonName);

/**
 * Tiers measured from Roboto (semibold 600 for titles, bold 700 for tabs).
 * The tab label is "Saved". Side padding is 4dp, so four tabs stay on one row.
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
  "320@1": "A",
  "320@1.3": "B",
  "320@1.5": "B",
  "320@2": "B",
  "390@1": "A",
  "390@1.3": "A",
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
    expect(measureText("Saved", 16, "bold")).toBeCloseTo(43.95, 1);
    expect(measureText("Near Me", 16, "bold")).toBeCloseTo(60.98, 1);
    expect(measureText("Browse", 16, "bold")).toBeCloseTo(53.48, 1);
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

  it("keeps all four tabs on one row and records the widest label against the slot", () => {
    expect(TAB_SLOT_PAD).toBe(4);
    const measured = [
      { width: 320, scale: 1, slot: 72, labelPx: 60.9765625, tier: "A" as const },
      { width: 320, scale: 1.3, slot: 72, labelPx: 79.26953125, tier: "B" as const },
      { width: 320, scale: 1.5, slot: 72, labelPx: 91.46484375, tier: "B" as const },
      { width: 320, scale: 2, slot: 72, labelPx: 121.953125, tier: "B" as const },
      { width: 390, scale: 1, slot: 89.5, labelPx: 60.9765625, tier: "A" as const },
      { width: 390, scale: 1.3, slot: 89.5, labelPx: 79.26953125, tier: "A" as const },
      { width: 390, scale: 1.5, slot: 89.5, labelPx: 91.46484375, tier: "B" as const },
      { width: 390, scale: 2, slot: 89.5, labelPx: 121.953125, tier: "B" as const },
    ];
    for (const row of measured) {
      const natural = theme.fontSize.caption * row.scale;
      const widest = TAB_LABELS.map((label) => ({
        label,
        px: measureText(label, natural, "bold"),
      })).reduce((best, item) => (item.px > best.px ? item : best));
      const layout = tabBarLayout(row.width, row.scale, TAB_LABELS);
      expect(widest.label, `${row.width}@${row.scale}`).toBe("Near Me");
      expect(widest.px, `${row.width}@${row.scale}`).toBeCloseTo(row.labelPx, 2);
      expect(tabSlotWidth(row.width, 4), `${row.width}@${row.scale}`).toBe(row.slot);
      expect(layout.slot).toBe(row.slot);
      expect(layout.tier).toBe(row.tier);
      expect(layout.rows).toBe(1);
      expect(layout.tier).not.toBe("C");
    }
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
    expect(tabs).toContain('label: "Saved"');
    expect(tabs).toContain('icon: "♥"');
    expect(tabs).toContain('name: "favorites"');
    expect(tabs).toContain('href: "/favorites"');
    expect(tabs).not.toContain('label: "Favorites"');
    expect(favorites).toContain('landmark="Saved"');
    expect(favorites).toContain("Show saved on map");
    expect(favorites).not.toContain("My Favorites");
    expect(favorites).not.toContain("favorites on map");
    expect(favorites).toContain('openPlantFromList(plant.id, order, "favorites")');
    expect(ui).not.toContain("Save to Favorites");
    expect(ui).not.toContain("from favorites");
    expect(ui).toContain("Add to Saved");
    expect(ui).toContain("from Saved");
    const favoriteAt = ui.indexOf("\n  favorite:");
    const favorite = ui.slice(favoriteAt, ui.indexOf("favoriteLarge:", favoriteAt));
    expect(favorite).toContain("borderWidth: 1.5");
    expect(favorite).toContain("paddingHorizontal: theme.space.xs");
    expect(favorite).toContain("minWidth: theme.size.button");
  });
});
