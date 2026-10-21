import { ReactNode, useState } from "react";
import { Platform, RefreshControl, ScrollView, StatusBar, StyleSheet, View, type LayoutChangeEvent } from "react-native";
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
  refreshing = false,
  onRefresh,
}: {
  children: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  topInset?: boolean;
  landmark?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const insets = useSafeAreaInsets();
  const topPad = (topInset ? topInsetPx(insets.top) : 0) + theme.space.md;
  const [headerHeight, setHeaderHeight] = useState(topPad + theme.size.minTap + theme.space.md);

  function onHeaderLayout(event: LayoutChangeEvent) {
    const next = Math.ceil(event.nativeEvent.layout.height);
    setHeaderHeight((current) => (current === next ? current : next));
  }

  return (
    <View
      role="main"
      accessibilityLabel={landmark}
      style={[
        styles.screen,
        { paddingTop: header ? 0 : topPad, paddingBottom: scroll ? 0 : Math.max(insets.bottom, theme.space.md) },
      ]}
    >
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: header ? headerHeight + theme.space.sm : theme.space.sm,
              paddingBottom: Math.max(insets.bottom, theme.space.lg) + theme.space.xl,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.saguaro} colors={[theme.colors.saguaro]} />
            ) : undefined
          }
        >
          <View style={styles.column}>{children}</View>
        </ScrollView>
      ) : (
        <View
          style={[
            styles.content,
            styles.column,
            styles.scroll,
            { paddingTop: header ? headerHeight + theme.space.sm : theme.space.sm },
          ]}
        >
          {children}
        </View>
      )}
      {header ? (
        <View onLayout={onHeaderLayout} style={[styles.header, { paddingTop: topPad }]}>
          {header}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  scroll: {
    flex: 1,
  },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingHorizontal: theme.space.lg,
    paddingBottom: theme.space.md,
    backgroundColor: theme.colors.sand,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.line,
  },
  content: {
    paddingHorizontal: theme.space.lg,
  },
  column: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    gap: theme.space.lg,
  },
});
