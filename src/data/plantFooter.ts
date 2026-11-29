import { theme } from "@/theme/theme";
import { plantCounterLabel } from "@/data/plantSwipe";

/**
 * Text widths measured in Chrome system-ui at the sizes the footer actually
 * draws: button labels at 20px semibold, the counter at 21px semibold.
 * NBSP keeps each arrow on its word, so those pairs are one unbreakable word.
 * A phone text size multiplies these widths. Padding and borders do not scale.
 */
const BUTTON_WORD_PX = {
  previousWord: 98.171875,
  plant: 52.671875,
  next: 47.921875,
  plantArrow: 65.234375,
  previousLabel: 156.03125,
  nextLabel: 118.34375,
} as const;

const COUNTER_PX = 116.71875;
const COUNTER_DIGIT_PX = 12.015625;

export const PLANT_BUTTON_CHROME_X = theme.space.md * 2 + 2 * 2;

export type PlantFooterTier = "row" | "split" | "stack";

export function plantFooterContentWidth(windowWidth: number): number {
  return Math.min(720, Math.max(0, windowWidth - theme.space.lg * 2));
}

function scaled(base: number, fontScale: number): number {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  return base * scale;
}

export function plantWidestWord(fontScale: number): number {
  return Math.max(
    scaled(BUTTON_WORD_PX.previousWord, fontScale),
    scaled(BUTTON_WORD_PX.plant, fontScale),
    scaled(BUTTON_WORD_PX.next, fontScale),
    scaled(BUTTON_WORD_PX.plantArrow, fontScale),
  );
}

export function plantWidestLabel(fontScale: number): number {
  return Math.max(scaled(BUTTON_WORD_PX.previousLabel, fontScale), scaled(BUTTON_WORD_PX.nextLabel, fontScale));
}

export function plantCounterWidth(index: number, count: number, fontScale: number): number {
  const label = plantCounterLabel(index, count);
  const digits = label.replace(/\D/g, "").length;
  const extraDigits = Math.max(0, digits - 2);
  return scaled(COUNTER_PX + extraDigits * COUNTER_DIGIT_PX, fontScale);
}

/** First tier where the widest unbreakable word fits in the button it would get. */
export function plantFooterTier(input: {
  contentWidth: number;
  counterWidth: number;
  widestWord: number;
  widestLabel: number;
  gap?: number;
  buttonChrome?: number;
}): PlantFooterTier {
  const gap = input.gap ?? theme.space.sm;
  const chrome = input.buttonChrome ?? PLANT_BUTTON_CHROME_X;
  const word = input.widestWord + chrome;
  const rowSlot = (input.contentWidth - input.counterWidth - gap * 2) / 2;
  if (rowSlot > 0 && word <= rowSlot) return "row";
  const splitSlot = (input.contentWidth - gap) / 2;
  if (splitSlot > 0 && word <= splitSlot) return "split";
  return "stack";
}

export function plantFooterChoice(windowWidth: number, fontScale: number, index: number, count: number): PlantFooterTier {
  return plantFooterTier({
    contentWidth: plantFooterContentWidth(windowWidth),
    counterWidth: plantCounterWidth(index, count, fontScale),
    widestWord: plantWidestWord(fontScale),
    widestLabel: plantWidestLabel(fontScale),
  });
}

export function plantFooterButtonLines(
  tier: PlantFooterTier,
  windowWidth: number,
  fontScale: number,
  index: number,
  count: number,
): 1 | 2 {
  const contentWidth = plantFooterContentWidth(windowWidth);
  const gap = theme.space.sm;
  let slot = contentWidth;
  if (tier === "row") slot = (contentWidth - plantCounterWidth(index, count, fontScale) - gap * 2) / 2;
  else if (tier === "split") slot = (contentWidth - gap) / 2;
  if (plantWidestLabel(fontScale) + PLANT_BUTTON_CHROME_X <= slot) return 1;
  return 2;
}

/** Height of the sticky footer, including its own top padding and bottom inset. */
export function plantFooterBlockHeight(
  tier: PlantFooterTier,
  fontScale: number,
  bottomInset = 0,
  buttonLines: 1 | 2 = 1,
): number {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  const text = theme.lineHeight.bodyLarge * scale;
  const button = Math.max(theme.size.button, text * buttonLines + theme.space.sm * 2 + 4);
  const counter = theme.lineHeight.title3 * scale;
  const gap = theme.space.sm;
  const frame = theme.space.sm + Math.max(bottomInset, theme.space.md) + 1;
  if (tier === "row") return frame + button;
  if (tier === "split") return frame + counter + gap + button;
  return frame + counter + gap + button + gap + button;
}

export function plantFooterMetrics(
  windowWidth: number,
  fontScale: number,
  index: number,
  count: number,
  bottomInset = 0,
): { tier: PlantFooterTier; height: number; buttonLines: 1 | 2 } {
  const tier = plantFooterChoice(windowWidth, fontScale, index, count);
  const buttonLines = plantFooterButtonLines(tier, windowWidth, fontScale, index, count);
  return {
    tier,
    buttonLines,
    height: plantFooterBlockHeight(tier, fontScale, bottomInset, buttonLines),
  };
}

/** Sticky only while the footer would cover 35% of the window or less. */
export function plantFooterIsSticky(footerHeight: number, windowHeight: number): boolean {
  if (!(windowHeight > 0) || !(footerHeight > 0)) return true;
  return footerHeight * 100 <= windowHeight * 35;
}
