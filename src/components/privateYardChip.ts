import { theme } from "@/theme/theme";

/**
 * The private-yard card chip from the map-card mockup (`.pychip`).
 * 1x is 16px semibold; 2x doubles it to 32px. The line height is 1.3.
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
  const fontSize = 16 * scale;
  return {
    fontSize,
    lineHeight: Math.round(fontSize * 1.3),
    fontWeight: "600",
  };
}
