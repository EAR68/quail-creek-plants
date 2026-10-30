import { measureText, type MeasuredWeight } from "@/components/measuredText";
import { theme } from "@/theme/theme";

/**
 * Large-type tiers, measured the same way as the plant footer.
 * A word may break only at a space or an existing hyphen. The widest of those
 * pieces is measured in Roboto at the current font size. textBreakStrategy
 * "simple" and hyphenation "none" keep the phone from inventing a break.
 */

export type ListCardTier = "A" | "B";
export type TabTier = "A" | "B" | "C";

/** Favorite button chrome from FavoriteButton: horizontal padding plus the border. */
export const FAVORITE_CHROME_X = theme.space.xs * 2 + 1.5 * 2;
export const FAVORITE_LABEL = "Saved";

/** Rendered floor for a shrunk tab label. It does not grow with the font scale. */
export const TAB_LABEL_FLOOR_PX = 18;
export const TAB_SLOT_PAD = 4;
export const TAB_ROW_MIN_DP = 56;

const TITLE_SIZE = theme.fontSize.title3;
const TAB_SIZE = theme.fontSize.caption;

/**
 * Horizontal inset of a stacked title. 6dp leaves "Mediterranean" whole
 * at 2x text on a 320dp phone. A wider inset clips that word.
 */
export const STACKED_TITLE_INSET = 6;

export function unbreakablePieces(text: string): string[] {
  const pieces: string[] = [];
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    const bits = word.split("-");
    if (bits.length === 1) {
      pieces.push(word);
      continue;
    }
    bits.forEach((bit, index) => {
      if (index < bits.length - 1) pieces.push(`${bit}-`);
      else if (bit) pieces.push(bit);
    });
  }
  return pieces;
}

export function wrapMeasuredLines(
  text: string,
  width: number,
  fontSize: number,
  weight: MeasuredWeight,
): string[] {
  const space = measureText(" ", fontSize, weight);
  const lines: string[] = [];
  let line = "";
  let lineWidth = 0;
  for (const word of text.split(/\s+/)) {
    if (!word) continue;
    const bits = word.split("-");
    const parts: string[] = [];
    if (bits.length === 1) parts.push(word);
    else {
      bits.forEach((bit, index) => {
        if (index < bits.length - 1) parts.push(`${bit}-`);
        else if (bit) parts.push(bit);
      });
    }
    parts.forEach((part, index) => {
      const gap = index === 0 && line ? space : 0;
      const partWidth = measureText(part, fontSize, weight);
      if (line && lineWidth + gap + partWidth > width) {
        lines.push(line);
        line = part;
        lineWidth = partWidth;
        return;
      }
      if (gap) line += " ";
      line += part;
      lineWidth += gap + partWidth;
    });
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [""];
}

export function widestPiece(text: string, fontSize: number, weight: MeasuredWeight): number {
  const pieces = unbreakablePieces(text);
  if (pieces.length === 0) return 0;
  return Math.max(...pieces.map((piece) => measureText(piece, fontSize, weight)));
}

function scaleOf(fontScale: number): number {
  const scale = Number(fontScale);
  return scale > 0 ? scale : 1;
}

/** Outer width of a home-list card: the screen gutter, capped at the column. */
export function homeCardOuterWidth(windowWidth: number): number {
  return Math.min(720, Math.max(0, windowWidth - theme.space.lg * 2));
}

export function favoriteButtonWidth(fontScale: number): number {
  const label = measureText(FAVORITE_LABEL, theme.fontSize.caption * scaleOf(fontScale), "semibold");
  return Math.max(theme.size.button, label + FAVORITE_CHROME_X);
}

/**
 * Title width. Tier A is beside the thumbnail and the favorite button.
 * Tier B is the card's inner width, under a full-bleed photo.
 * The thumbnail stays theme.size.listThumb. It is never reduced to make A fit.
 */
export function homeTitleWidth(
  windowWidth: number,
  tier: ListCardTier,
  fontScale: number,
  cardWidth = homeCardOuterWidth(windowWidth),
  thumb: number = theme.size.listThumb,
): number {
  const inner = Math.max(0, cardWidth - theme.space.md * 2);
  if (tier === "B") return Math.max(0, cardWidth - STACKED_TITLE_INSET * 2);
  return Math.max(0, inner - theme.space.md - favoriteButtonWidth(fontScale) - thumb - theme.space.md);
}

function titleOverflows(title: string, width: number, fontScale: number): boolean {
  const size = TITLE_SIZE * scaleOf(fontScale);
  if (widestPiece(title, size, "semibold") > width) return true;
  return wrapMeasuredLines(title, width, size, "semibold").length > 3;
}

/** One tier for the whole screen. Any visible title that needs B puts every card on B. */
export function listCardTier(
  cardWidth: number,
  fontScale: number,
  titles: readonly string[],
  thumb: number = theme.size.listThumb,
): ListCardTier {
  const beside = homeTitleWidth(0, "A", fontScale, cardWidth, thumb);
  return titles.some((title) => titleOverflows(title, beside, fontScale)) ? "B" : "A";
}

export function homeListCardTier(windowWidth: number, fontScale: number, titles: readonly string[]): ListCardTier {
  return listCardTier(homeCardOuterWidth(windowWidth), fontScale, titles);
}

export function homeTitleLines(title: string, windowWidth: number, fontScale: number, tier: ListCardTier): string[] {
  const size = TITLE_SIZE * scaleOf(fontScale);
  return wrapMeasuredLines(title, homeTitleWidth(windowWidth, tier, fontScale), size, "semibold");
}

export function tabSlotWidth(barWidth: number, columns: number): number {
  if (!(columns > 0)) return 0;
  return barWidth / columns - TAB_SLOT_PAD * 2;
}

export function tabRowColumns(count: number): number {
  return Math.max(1, Math.ceil(count / 2));
}

function labelSizeThatFits(labels: readonly string[], slot: number, maxSize: number): number {
  let size = maxSize;
  for (const label of labels) {
    const atOne = measureText(label, 1, "bold");
    if (atOne <= 0) continue;
    size = Math.min(size, slot / atOne);
  }
  return size;
}

export type TabBarLayout = {
  tier: TabTier;
  /** Rendered label size in px. Native styles divide by the font scale so it is not applied twice. */
  fontSize: number;
  columns: number;
  rows: 1 | 2;
  slot: number;
};

/**
 * Tier A: 28dp icon and the label on one line at the system size, when every
 * unbreakable word fits the slot. Tier B: the same row, with the label shrunk
 * down to TAB_LABEL_FLOOR_PX. Tier C: two rows, only when the floor still
 * does not fit. The floor is 18px on screen and does not grow with font scale.
 */
export function tabBarLayout(barWidth: number, fontScale: number, labels: readonly string[]): TabBarLayout {
  const scale = scaleOf(fontScale);
  const natural = TAB_SIZE * scale;
  const columns = Math.max(1, labels.length);
  const slot = tabSlotWidth(barWidth, columns);
  const wordsFit = labels.every((label) => widestPiece(label, natural, "bold") <= slot);
  const linesFit = labels.every((label) => measureText(label, natural, "bold") <= slot);
  if (wordsFit && linesFit) {
    return { tier: "A", fontSize: natural, columns, rows: 1, slot };
  }
  const fitted = labelSizeThatFits(labels, slot, natural);
  if (fitted >= TAB_LABEL_FLOOR_PX) {
    return { tier: "B", fontSize: fitted, columns, rows: 1, slot };
  }
  const stackedColumns = tabRowColumns(labels.length);
  const wideSlot = tabSlotWidth(barWidth, stackedColumns);
  const wideFit = labelSizeThatFits(labels, wideSlot, natural);
  const fontSize = wideFit >= TAB_LABEL_FLOOR_PX ? Math.min(natural, wideFit) : TAB_LABEL_FLOOR_PX;
  return { tier: "C", fontSize, columns: stackedColumns, rows: 2, slot: wideSlot };
}
