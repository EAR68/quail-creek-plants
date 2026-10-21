import { offlineLines } from "@/components/mapFallback";
import { cardHeaderLayout, closeControlHeight, plantCardMaxHeight, plantCardScrollMax } from "@/components/plantCard";
import { PRIVATE_YARD_LABEL } from "@/data/yardExactSpotCopy";
import { theme } from "@/theme/theme";

/**
 * The private-yard chip. Type is the 18pt body size, semibold, and it scales
 * with the phone text size. Line height is the body line height.
 */
export const privateYardChipBox = {
  backgroundColor: theme.colors.sandDeep,
  borderColor: theme.colors.terracotta,
  borderWidth: 2,
  borderRadius: 24,
  minHeight: 48,
  paddingVertical: 6,
  paddingHorizontal: 14,
  marginVertical: 8,
} as const;

export function privateYardChipType(fontScale = 1): {
  fontSize: number;
  lineHeight: number;
  fontWeight: "600";
} {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  return {
    fontSize: theme.fontSize.body * scale,
    lineHeight: theme.lineHeight.body * scale,
    fontWeight: "600",
  };
}

function textHeight(text: string, fontSize: number, lineHeight: number, width: number): number {
  const lines = offlineLines(text, fontSize, Math.max(fontSize, width)).length;
  return lines * lineHeight;
}

/** More details and Save, side by side, at this text size. */
function actionRowHeight(scale: number, inner: number): number {
  const saveWidth = Math.max(theme.size.button, Math.ceil(42 * scale));
  const moreWidth = Math.max(48, inner - theme.space.sm - saveWidth - theme.space.lg * 2);
  const font = theme.fontSize.bodyLarge * scale;
  const line = theme.lineHeight.bodyLarge * scale;
  const lines = offlineLines("More details ›", font, moreWidth).length;
  const moreHeight = Math.max(theme.size.button, Math.ceil(lines * line + theme.space.md * 2));
  const saveHeight = Math.max(theme.size.button, Math.ceil(49 * scale + theme.space.xs * 2));
  return Math.max(moreHeight, saveHeight);
}

export function privateYardChipBlockHeight(text: string, fontScale: number, width: number): number {
  const type = privateYardChipType(fontScale);
  const inner = Math.max(
    type.fontSize,
    width - privateYardChipBox.paddingHorizontal * 2 - privateYardChipBox.borderWidth * 2,
  );
  return (
    textHeight(text, type.fontSize, type.lineHeight, inner) +
    privateYardChipBox.paddingVertical * 2 +
    privateYardChipBox.borderWidth * 2 +
    privateYardChipBox.marginVertical * 2
  );
}

/**
 * Full sentence when that chip sits completely above More details and Save.
 * Otherwise the card uses the short line. A tall map still has room at large text.
 */
export function privateYardCardChip(input: {
  fontScale: number;
  viewportWidth: number;
  mapHeight: number;
  plantName: string;
}): "full" | "short" {
  const scale = Math.max(0.1, Number(input.fontScale) || 1);
  const width = Math.max(48, Math.round(Number(input.viewportWidth) || 0));
  const mapHeight = Math.max(0, Math.round(Number(input.mapHeight) || 0));
  const header = cardHeaderLayout(width, scale);
  const column = header.stacked ? header.inner : Math.max(48, header.inner - 72 - theme.space.md);
  const chipHeight = privateYardChipBlockHeight(PRIVATE_YARD_LABEL, scale, column);
  const nameHeight = textHeight(
    input.plantName || "Plant",
    theme.fontSize.title3 * scale,
    theme.lineHeight.title3 * scale,
    column,
  );
  const cardCap = plantCardMaxHeight(mapHeight);
  const scrollMax = plantCardScrollMax(
    cardCap,
    closeControlHeight(scale) + actionRowHeight(scale, header.inner),
    theme.space.md,
    theme.space.sm * 2,
  );
  return nameHeight + chipHeight <= scrollMax ? "full" : "short";
}
