/**
 * Quail Creek Wonder design tokens.
 * Based on the approved handoff. Body text is 18pt (the handoff file
 * used 17). Every other type step is that file's size times 18/17, rounded.
 * Change this file to restyle the app. Screens use these tokens.
 *
 * Do not set allowFontScaling to false on reading text. Tab labels stay on
 * one line, shrink to fit down to 18px, and move to two rows when that is
 * not enough. The tab icon stays 28dp. A word is never split.
 * Other text should scale with the phone.
 */

export const colors = {
  ink: "#1F1A17",
  inkMuted: "#4A4038",
  /** Team sign-in label on sand. 8.8:1, above the 4.5:1 text minimum. */
  teamSignInLabel: "#4A4038",
  sand: "#F7EFE2",
  surface: "#FFFFFF",
  sandDeep: "#EADBC2",
  saguaro: "#2F5D3A",
  terracotta: "#A3402A",
  sky: "#1E5A85",
  onColor: "#FFFFFF",
  border: "#8A7B6A",
  focus: "#1E5A85",
  white: "#FFFFFF",
  card: "#FFFFFF",
  sage: "#2F5D3A",
  inkSoft: "#4A4038",
  location: "#1E5A85",
  danger: "#7F1D1D",
  dangerBg: "#F8D6D0",
  cautionBg: "#F8E6C8",
  factBg: "#EEF3F8",
  lookCloserBg: "#E8F1E4",
  line: "#8A7B6A",
} as const;

export const fontSize = {
  eyebrow: 15,
  caption: 16,
  body: 18,
  bodyLarge: 20,
  title3: 21,
  title2: 25,
  title1: 30,
  display: 36,
} as const;

export const lineHeight = {
  caption: 23,
  body: 28,
  bodyLarge: 30,
  title3: 28,
  title2: 32,
  title1: 36,
  display: 42,
} as const;

export const fontWeight = {
  regular: "400",
  semibold: "600",
  bold: "700",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const size = {
  minTap: 48,
  tabBar: 72,
  listThumb: 72,
  iconInline: 24,
  iconTab: 28,
  mapPin: 48,
  button: 56,
} as const;

export const shadow = {
  card: {
    shadowColor: "#1F1A17",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
} as const;

export const categoryGlyph: Record<string, string> = {
  "Cactus/Succulent": "🌵",
  Tree: "🌳",
  Shrub: "🌿",
  "Wildflower/Ornamental": "🌼",
  Grass: "🌾",
};

export const categoryThumb: Record<string, string> = {
  "Cactus/Succulent": "#DCE8D5",
  Tree: "#E5E0C8",
  Shrub: "#F1D7CC",
  "Wildflower/Ornamental": "#F6E7B5",
  Grass: "#E7E2C9",
};

export const categoryColor: Record<string, string> = {
  "Cactus/Succulent": colors.saguaro,
  Tree: colors.saguaro,
  Shrub: colors.saguaro,
  "Wildflower/Ornamental": colors.saguaro,
  Grass: colors.saguaro,
};

export const theme = {
  colors,
  fontSize,
  lineHeight,
  fontWeight,
  space,
  radius,
  size,
  shadow,
  categoryGlyph,
  categoryThumb,
};

export type Theme = typeof theme;
