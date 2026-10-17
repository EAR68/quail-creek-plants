import { ReactNode } from "react";
import { Platform, ScrollView, StatusBar, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { theme } from "@/theme/theme";

function topInsetPx(insetTop: number): number {
  const fallback = Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0;
  return Math.max(0, insetTop || 0, fallback);
}

export function Screen({
  children,
  header,
  scroll = true,
  topInset = true,
  landmark = "Main",
}: {
  children: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  topInset?: boolean;
  landmark?: string;
}) {
  const insets = useSafeAreaInsets();
  const paddingTop = topInset ? topInsetPx(insets.top) + theme.space.md : theme.space.md;
  return (
    <View
      role="main"
      accessibilityLabel={landmark}
      style={[
        styles.screen,
        { paddingTop, paddingBottom: scroll ? 0 : Math.max(insets.bottom, theme.space.md) },
      ]}
    >
      {header ? <View style={styles.header}>{header}</View> : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Math.max(insets.bottom, theme.space.lg) + theme.space.xl },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.column}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.column, { flex: 1 }]}>{children}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  header: {
    paddingHorizontal: theme.space.lg,
    paddingBottom: theme.space.xs,
  },
  content: {
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.sm,
  },
  column: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    gap: theme.space.lg,
  },
});
