/**
 * Browse search field. The placeholder was measured in Chrome at 18px
 * regular weight: 361.15px for the full string. Screen padding is 16,
 * the field padding is 12, and the border is 1.5, so a 360dp phone
 * cannot fit that string on one line.
 */

export const SEARCH_PLACEHOLDER = "Search names, or try purple or hummingbirds";

const MEASURED_WIDTH_AT_18 = 361.15;
const SCREEN_PADDING = 16;
const COLUMN_MAX = 720;
const FIELD_PADDING = 12;
const FIELD_BORDER = 1.5;
const BODY_FONT = 18;
const BODY_LINE = 28;
const MIN_FIELD = 56;
/** Four lines at 200% text. Taller than this, the prompt has to shorten. */
const MAX_FIELD_HEIGHT = 4 * BODY_LINE * 2;

export type PlaceholderLayout = {
  text: string;
  lines: string[];
  fontSize: number;
  lineHeight: number;
  innerWidth: number;
  lineCount: number;
  fieldHeight: number;
  fits: boolean;
  shortened: boolean;
};

export function searchFieldInnerWidth(screenWidth: number): number {
  const content = Math.max(0, screenWidth - SCREEN_PADDING * 2);
  const column = Math.min(content, COLUMN_MAX);
  return Math.max(0, column - FIELD_PADDING * 2 - FIELD_BORDER * 2);
}

function charWidth(fontSize: number): number {
  return (MEASURED_WIDTH_AT_18 / SEARCH_PLACEHOLDER.length) * (fontSize / BODY_FONT);
}

function wrapWords(text: string, innerWidth: number, fontSize: number): string[] {
  const width = charWidth(fontSize);
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && next.length * width > innerWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function overflows(lines: readonly string[], innerWidth: number, fontSize: number, lineHeight: number): boolean {
  const width = charWidth(fontSize);
  if (lines.length * lineHeight > MAX_FIELD_HEIGHT) return true;
  return lines.some((line) => line.length * width > innerWidth + 0.01);
}

export function searchPlaceholderLayout(screenWidth: number, fontScale = 1): PlaceholderLayout {
  const scale = Math.max(1, Number(fontScale) || 1);
  const fontSize = BODY_FONT * scale;
  const lineHeight = BODY_LINE * scale;
  const innerWidth = searchFieldInnerWidth(screenWidth);
  let text = SEARCH_PLACEHOLDER;
  let shortened = false;
  let lines = wrapWords(text, innerWidth, fontSize);
  if (overflows(lines, innerWidth, fontSize, lineHeight)) {
    shortened = true;
    const words = SEARCH_PLACEHOLDER.split(" ");
    while (words.length > 1 && overflows(lines, innerWidth, fontSize, lineHeight)) {
      words.pop();
      text = words.join(" ");
      lines = wrapWords(text, innerWidth, fontSize);
    }
  }
  const fits = text.length > 0 && !overflows(lines, innerWidth, fontSize, lineHeight);
  return {
    text,
    lines,
    fontSize,
    lineHeight,
    innerWidth,
    lineCount: lines.length,
    fieldHeight: Math.max(MIN_FIELD, lines.length * lineHeight + FIELD_BORDER * 2),
    fits,
    shortened,
  };
}
