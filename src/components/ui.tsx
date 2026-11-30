import { type Href, router } from "expo-router";
import { type ReactNode, type Ref } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { readFontScale } from "@/components/fontScale";
import { colors, theme } from "@/theme/theme";

type TextKind =
  | "display"
  | "title1"
  | "title2"
  | "title3"
  | "bodyLarge"
  | "body"
  | "caption"
  | "button"
  | "title"
  | "heading";

const kindStyle: Record<TextKind, TextStyle> = {
  display: {
    fontSize: theme.fontSize.display,
    lineHeight: theme.lineHeight.display,
    fontWeight: theme.fontWeight.bold,
  },
  title1: {
    fontSize: theme.fontSize.title1,
    lineHeight: theme.lineHeight.title1,
    fontWeight: theme.fontWeight.bold,
  },
  title: {
    fontSize: theme.fontSize.title1,
    lineHeight: theme.lineHeight.title1,
    fontWeight: theme.fontWeight.bold,
  },
  title2: {
    fontSize: theme.fontSize.title2,
    lineHeight: theme.lineHeight.title2,
    fontWeight: theme.fontWeight.bold,
  },
  heading: {
    fontSize: theme.fontSize.title2,
    lineHeight: theme.lineHeight.title2,
    fontWeight: theme.fontWeight.bold,
  },
  title3: {
    fontSize: theme.fontSize.title3,
    lineHeight: theme.lineHeight.title3,
    fontWeight: theme.fontWeight.semibold,
  },
  bodyLarge: {
    fontSize: theme.fontSize.bodyLarge,
    lineHeight: theme.lineHeight.bodyLarge,
    fontWeight: theme.fontWeight.regular,
  },
  body: {
    fontSize: theme.fontSize.body,
    lineHeight: theme.lineHeight.body,
    fontWeight: theme.fontWeight.regular,
  },
  caption: {
    fontSize: theme.fontSize.caption,
    lineHeight: theme.lineHeight.caption,
    fontWeight: theme.fontWeight.semibold,
  },
  button: {
    fontSize: theme.fontSize.bodyLarge,
    lineHeight: theme.lineHeight.bodyLarge,
    fontWeight: theme.fontWeight.semibold,
  },
};

export function AppText({
  kind = "body",
  color = colors.ink,
  style,
  ...props
}: TextProps & { kind?: TextKind; color?: string }) {
  const base = kindStyle[kind];
  // Web only. Like Android, honour maxFontSizeMultiplier. The Field check web
  // harness (vc56 UI shots) also sets __QA_SCALE_STYLE so explicit style sizes
  // scale as they do on the phone; app web pages keep their own pre-scaled sizes.
  const cap = typeof props.maxFontSizeMultiplier === "number" && props.maxFontSizeMultiplier >= 1 ? props.maxFontSizeMultiplier : Infinity;
  const scale = Platform.OS === "web" ? Math.min(readFontScale(), cap) : 1;
  if (scale === 1) return <Text {...props} style={[base, { color }, style]} />;
  const grow = (entry: TextStyle): TextStyle => ({
    ...entry,
    ...(typeof entry.fontSize === "number" ? { fontSize: entry.fontSize * scale } : null),
    ...(typeof entry.lineHeight === "number" ? { lineHeight: entry.lineHeight * scale } : null),
  });
  const scaleStyle = typeof window !== "undefined" && Boolean((window as Window & { __QA_SCALE_STYLE?: boolean }).__QA_SCALE_STYLE);
  if (!scaleStyle) return <Text {...props} style={[grow(base), { color }, style]} />;
  const own = (typeof StyleSheet.flatten === "function"
    ? StyleSheet.flatten(style)
    : Object.assign({}, ...[style].flat(Infinity as 1).filter((entry) => entry && typeof entry === "object"))) as TextStyle | undefined;
  return <Text {...props} style={[grow(base), { color }, own ? grow(own) : null]} />;
}

type ButtonTone = "primary" | "secondary" | "text" | "sage" | "terracotta" | "quiet" | "danger";

export function AppButton({
  label,
  href,
  onPress,
  tone = "primary",
  accessibilityLabel,
  disabled,
  busy = false,
  style,
  numberOfLines,
  buttonRef,
}: {
  label: string;
  href?: Href;
  onPress?: () => void;
  tone?: ButtonTone;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** In progress. Stays focusable; aria-busy instead of a disabled control. */
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  numberOfLines?: number;
  buttonRef?: Ref<View>;
}) {
  const resolved = tone === "sage" ? "primary" : tone === "quiet" ? "secondary" : tone === "terracotta" ? "primary" : tone === "danger" ? "primary" : tone;
  const textColor =
    disabled || busy ? colors.ink : resolved === "primary" ? colors.onColor : colors.saguaro;
  function press() {
    if (disabled || busy) return;
    onPress?.();
    if (href) router.push(href);
  }
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy }}
      aria-busy={busy || undefined}
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        styles.button,
        resolved === "primary" ? styles.primary : resolved === "text" ? styles.textButton : styles.secondary,
        (disabled || busy) && styles.disabled,
        pressed && !busy && styles.pressed,
        style,
      ]}
    >
      <AppText kind="button" color={textColor} numberOfLines={numberOfLines} style={styles.buttonLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function BackBar({ label = "Back" }: { label?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.back()}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <AppText kind="button" color={colors.ink}>
        ‹ {label}
      </AppText>
    </Pressable>
  );
}

export function FavoriteButton({
  saved,
  onPress,
  plantName,
  large = false,
}: {
  saved: boolean;
  onPress: () => void;
  plantName: string;
  large?: boolean;
}) {
  const label = saved ? "Saved" : large ? "Add to Saved" : "Save";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? `Remove ${plantName} from Saved` : `Save ${plantName}`}
      accessibilityState={{ selected: saved }}
      onPress={onPress}
      style={({ pressed }) => [
        large ? styles.favoriteLarge : styles.favorite,
        pressed && styles.pressed,
      ]}
    >
      <AppText kind="title3" color={colors.terracotta} style={styles.heart} accessibilityElementsHidden>
        {saved ? "♥" : "♡"}
      </AppText>
      <AppText kind={large ? "button" : "caption"} color={colors.terracotta} style={styles.favoriteLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Badge({
  label,
  tone,
}: {
  label: string;
  tone: "sage" | "terracotta" | "sand";
}) {
  const background = tone === "sand" ? colors.sandDeep : tone === "terracotta" ? colors.terracotta : colors.saguaro;
  const color = tone === "sand" ? colors.ink : colors.onColor;
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <AppText kind="caption" color={color}>
        {label}
      </AppText>
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText kind="title3" accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: theme.size.button,
    paddingHorizontal: theme.space.lg,
    paddingVertical: theme.space.md,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: {
    backgroundColor: colors.saguaro,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.saguaro,
  },
  textButton: {
    backgroundColor: "transparent",
    minHeight: theme.size.minTap,
  },
  buttonLabel: {
    textAlign: "center",
    flexShrink: 1,
  },
  disabled: {
    backgroundColor: colors.sandDeep,
    borderWidth: 0,
  },
  pressed: {
    opacity: 0.88,
  },
  back: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    alignSelf: "flex-start",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: colors.surface,
    ...theme.shadow.card,
  },
  favorite: {
    minWidth: theme.size.button,
    minHeight: theme.size.button,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.xs,
    paddingVertical: theme.space.xs,
  },
  favoriteLarge: {
    minHeight: theme.size.button,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: colors.terracotta,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.sm,
    paddingHorizontal: theme.space.lg,
  },
  heart: {
    fontSize: 22,
    lineHeight: 26,
  },
  favoriteLabel: {
    textAlign: "center",
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: theme.radius.pill,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
    minHeight: theme.size.minTap,
    justifyContent: "center",
  },
  section: {
    gap: theme.space.sm,
  },
});
