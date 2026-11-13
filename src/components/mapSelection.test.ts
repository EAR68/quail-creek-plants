import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { focusedGapPadding } from "@/components/mapPageScript";
import {
  BROWSE_FADE_MS,
  browseFadeDuration,
  FOCUS_WHEN_CONTROLS_HIDE,
  FOCUS_WHEN_CONTROLS_RETURN,
} from "@/components/mapSelection";
import { cardHeaderLayout, plantCardMaxHeight } from "@/components/plantCard";
import { buildMapHtml } from "@/components/mapHtml";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Screenshot paths from QA's F_600 and F_360 logs. The Round 14 harness archive
 * was not on disk, so this is that case list: 7 direct plants and 12 See where
 * entries. Three text scales make 57 checks for one screen size.
 */
export const QA_DIRECT_IDS = [
  "tecoma-orange-jubilee",
  "slipper-plant",
  "lantana",
  "red-bird-of-paradise",
  "red-yucca",
  "ocotillo",
  "sacred-datura",
] as const;

export const QA_SEE_WHERE = [
  ["tecoma-orange-jubilee", 0],
  ["tecoma-orange-jubilee", 1],
  ["slipper-plant", 0],
  ["lantana", 0],
  ["lantana", 1],
  ["red-bird-of-paradise", 0],
  ["red-bird-of-paradise", 1],
  ["red-yucca", 0],
  ["ocotillo", 0],
  ["sacred-datura", 0],
  ["sacred-datura", 1],
  ["sacred-datura", 2],
] as const;

export const QA_CASES_PER_SCALE = QA_DIRECT_IDS.length + QA_SEE_WHERE.length;
export const QA_CASES_PER_SIZE = QA_CASES_PER_SCALE * 3;

describe("selected map chrome", () => {
  it("uses QA's 19 paths, 57 across the three text scales", () => {
    expect(QA_CASES_PER_SCALE).toBe(19);
    expect(QA_CASES_PER_SIZE).toBe(57);
  });

  it("fades the browse controls in 150ms, and instantly when motion is reduced", () => {
    expect(BROWSE_FADE_MS).toBe(150);
    expect(browseFadeDuration(false)).toBe(150);
    expect(browseFadeDuration(true)).toBe(0);
  });

  it("moves focus to Close when the controls hide, and back to Center on me", () => {
    expect(FOCUS_WHEN_CONTROLS_HIDE).toBe("Close preview");
    expect(FOCUS_WHEN_CONTROLS_RETURN).toBe("Center on me");
    const source = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(source).toContain("FOCUS_WHEN_CONTROLS_HIDE");
    expect(source).toContain("FOCUS_WHEN_CONTROLS_RETURN");
    expect(source).toContain("setAccessibilityFocus");
    expect(source).toContain("browseFadeDuration");
    expect(source).toContain("browseControls: fieldCheck || selectedId || seeAll ? 0 : 1");
    expect(source).toContain("styles.srOnly");
    expect(source).not.toContain("styles.titleChip");
    expect(source).toContain('accessibilityRole="header"');
  });

  it("hides the selected name chip and centers the pin in the measured gap", () => {
    const html = buildMapHtml([
      {
        id: "lantana",
        name: "Lantana",
        number: 1,
        latitude: 31.89,
        longitude: -110.94,
        color: "#2F5D3A",
      },
    ]);
    expect(html).toContain('function focusedGapPadding(chrome, viewport)');
    expect(html).toContain('"visibility": "none"');
    expect(html).toContain('map.setLayoutProperty("selected-label", "visibility", "none")');
    const sheet = plantCardMaxHeight(600);
    const pad = focusedGapPadding(
      { zoomTop: 12, zoomHeight: 96, sheetHeight: sheet },
      { width: 390, height: 600 },
    );
    expect(sheet).toBe(300);
    expect(pad.top).toBe(12 + 96 + 24);
    expect(pad.bottom).toBe(sheet + 24);
    expect(pad.left).toBe(24);
    expect(pad.right).toBe(24);
    const centerY = pad.top + (600 - pad.top - pad.bottom) / 2;
    const gapTop = 12 + 96;
    const cardTop = 600 - sheet;
    expect(centerY).toBeGreaterThanOrEqual(gapTop + 24);
    expect(centerY).toBeLessThanOrEqual(cardTop - 24);
    expect(centerY).toBeCloseTo((gapTop + 24 + cardTop - 24) / 2, 5);
  });

  it("puts Close on the name row at 100% text and on its own row at 2x", () => {
    const phone = cardHeaderLayout(390, 1);
    const large = cardHeaderLayout(390, 2);
    const narrow = cardHeaderLayout(360, 2);
    expect(phone.stacked).toBe(false);
    expect(phone.closeOnOwnRow).toBe(false);
    expect(phone.thumbBelowName).toBe(false);
    expect(phone.nameWidth).toBeGreaterThanOrEqual(Math.round((phone.inner - 72 - 12) * 0.6));
    expect(large.stacked).toBe(true);
    expect(large.closeOnOwnRow).toBe(true);
    expect(large.thumbBelowName).toBe(true);
    expect(large.rowMinHeight).toBeGreaterThanOrEqual(48);
    expect(narrow.stacked).toBe(true);
    expect(cardHeaderLayout(360, 1).thumbBelowName).toBe(false);
    expect(cardHeaderLayout(844, 1).stacked).toBe(false);
    const source = readFileSync(join(here, "../app/(tabs)/map.tsx"), "utf8");
    expect(source).not.toContain("Collapse");
    expect(source).not.toContain("sheetOpen");
    expect(source).toContain("✕ Close");
  });
});
