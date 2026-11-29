import { describe, expect, it } from "vitest";

import {
  plantButtonAccessLabel,
  plantButtonLabel,
  plantCounterLabel,
} from "@/data/plantSwipe";
import {
  plantFooterBlockHeight,
  plantFooterChoice,
  plantFooterIsSticky,
  plantFooterTier,
} from "@/data/plantFooter";

describe("plant footer tiers", () => {
  it("picks the first tier whose measured words fit", () => {
    expect(
      plantFooterTier({
        contentWidth: 480,
        counterWidth: 80,
        widestWord: 40,
        widestLabel: 120,
        gap: 8,
        buttonChrome: 28,
      }),
    ).toBe("row");

    expect(
      plantFooterTier({
        contentWidth: 288,
        counterWidth: 120,
        widestWord: 98,
        widestLabel: 156,
        gap: 8,
        buttonChrome: 28,
      }),
    ).toBe("split");

    expect(
      plantFooterTier({
        contentWidth: 288,
        counterWidth: 120,
        widestWord: 150,
        widestLabel: 230,
        gap: 8,
        buttonChrome: 28,
      }),
    ).toBe("stack");
  });

  it("uses the measured widths for a narrow phone", () => {
    expect(plantFooterChoice(320, 1, 4, 7)).toBe("split");
    expect(plantFooterChoice(320, 1.5, 4, 7)).toBe("stack");
    expect(plantFooterChoice(320, 2, 4, 7)).toBe("stack");
    expect(plantCounterLabel(4, 7)).toBe("Plant 5 of 7");
    expect(plantButtonLabel("previous")).toBe("‹\u00A0Previous plant");
    expect(plantButtonLabel("next")).toBe("Next plant\u00A0›");
    expect(plantButtonAccessLabel("next", "Ocotillo")).toBe("Next plant, Ocotillo");
    expect(plantButtonAccessLabel("previous", "Lantana")).toBe("Previous plant, Lantana");
    expect(plantButtonAccessLabel("next", "Ocotillo")).not.toMatch(/[‹›]/);
  });

  it("leaves the footer in the page when it would cover more than 35 percent", () => {
    const height = plantFooterBlockHeight("stack", 2, 0);
    expect(plantFooterIsSticky(height, height / 0.35)).toBe(true);
    expect(plantFooterIsSticky(height, height / 0.35 - 1)).toBe(false);
    expect(plantFooterIsSticky(100, 400)).toBe(true);
    expect(plantFooterIsSticky(141, 400)).toBe(false);
  });
});
