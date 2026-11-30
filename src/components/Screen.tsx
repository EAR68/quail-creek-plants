import { ReactNode, useLayoutEffect, useRef, useState, type ComponentProps, type RefObject } from "react";
import {
  Platform,
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { NativeViewGestureHandler } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { theme } from "@/theme/theme";

function GestureScroll({
  scrollRef,
  ...props
}: ComponentProps<typeof ScrollView> & { scrollRef?: RefObject<ScrollView | null> }) {
  const inner = useRef<ScrollView>(null);
  const handler = useRef<{ handlerTag?: number } | null>(null);
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node || !scrollRef) return;
    const tag = handler.current?.handlerTag;
    if (typeof tag === "number") (node as ScrollView & { handlerTag?: number }).handlerTag = tag;
    scrollRef.current = node;
  });
  return (
    <NativeViewGestureHandler ref={handler} disallowInterruption={false}>
      <ScrollView {...props} ref={inner} />
    </NativeViewGestureHandler>
  );
}

function topInsetPx(insetTop: number): number {
  const fallback = Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0;
  return Math.max(0, insetTop || 0, fallback);
}

export function Screen({
  children,
  header,
  footer,
  scroll = true,
  topInset = true,
  landmark = "Main",
  refreshing = false,
  onRefresh,
  scrollRef,
  onScroll,
  avoidKeyboard = false,
  onViewport,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  scroll?: boolean;
  topInset?: boolean;
  landmark?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  scrollRef?: RefObject<ScrollView | null>;
  onScroll?: (offsetY: number) => void;
  /** Shrinks the screen while the keyboard is open so the focused field stays visible. */
  avoidKeyboard?: boolean;
  /** The scroll area's visible height and where its content starts (below a sticky header). */
  onViewport?: (height: number, contentTop: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const topPad = (topInset ? topInsetPx(insets.top) : 0) + theme.space.md;
  const [headerHeight, setHeaderHeight] = useState(topPad + theme.size.minTap + theme.space.md);
  const [footerHeight, setFooterHeight] = useState(0);

  function onHeaderLayout(event: LayoutChangeEvent) {
    const next = Math.ceil(event.nativeEvent.layout.height);
    setHeaderHeight((current) => (current === next ? current : next));
  }

  const screen = (
    <View
      role="main"
      accessibilityLabel={landmark}
      style={[
        styles.screen,
        { paddingTop: header ? 0 : topPad, paddingBottom: scroll ? 0 : Math.max(insets.bottom, theme.space.md) },
      ]}
    >
      {scroll ? (
        <GestureScroll
          scrollRef={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: header ? headerHeight + theme.space.sm : theme.space.sm,
              paddingBottom: Math.max(insets.bottom, theme.space.lg) + theme.space.xl + footerHeight,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          onLayout={onViewport ? (event) => onViewport(event.nativeEvent.layout.height, header ? headerHeight + theme.space.sm : theme.space.sm) : undefined}
          automaticallyAdjustKeyboardInsets={avoidKeyboard}
          scrollEventThrottle={16}
          onScroll={onScroll ? (event) => onScroll(event.nativeEvent.contentOffset.y) : undefined}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.colors.saguaro} colors={[theme.colors.saguaro]} />
            ) : undefined
          }
        >
          <View style={styles.column}>{children}</View>
        </GestureScroll>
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
      {footer ? (
        <View
          onLayout={(event) => {
            const next = Math.ceil(event.nativeEvent.layout.height);
            setFooterHeight((current) => (current === next ? current : next));
          }}
          style={[styles.footer, { paddingBottom: Math.max(insets.bottom, theme.space.md) }]}
        >
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
  if (!avoidKeyboard) return screen;
  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16}>
      {screen}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.sand,
  },
  scroll: {
    flex: 1,
    minHeight: 0,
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
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 2,
    backgroundColor: theme.colors.sand,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.line,
    paddingHorizontal: theme.space.lg,
    paddingTop: theme.space.sm,
  },
  footerInner: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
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
