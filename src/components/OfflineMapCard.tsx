import { useEffect, useState } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View, type TextStyle } from "react-native";

import {
  OFFLINE_BODY,
  OFFLINE_HEADING,
  OFFLINE_SHOW_LIST,
  OFFLINE_TEXT_BREAK,
  OFFLINE_TRY_A11Y,
} from "@/components/mapFallback";
import {
  TRY_AGAIN_HOLD_MS,
  initialTryAgain,
  pressTryAgain,
  settleTryAgain,
  tryAgainDisabled,
  tryAgainLabel,
  type TryAgainResult,
} from "@/components/mapRetry";
import { AppButton, AppText } from "@/components/ui";
import { colors, theme } from "@/theme/theme";

const breakProps = {
  textBreakStrategy: OFFLINE_TEXT_BREAK.textBreakStrategy,
  android_hyphenationFrequency: OFFLINE_TEXT_BREAK.android_hyphenationFrequency,
  lineBreakStrategyIOS: OFFLINE_TEXT_BREAK.lineBreakStrategyIOS,
} as const;

const breakStyle = {
  hyphens: OFFLINE_TEXT_BREAK.hyphens,
  wordBreak: OFFLINE_TEXT_BREAK.wordBreak,
  overflowWrap: "normal",
} as TextStyle;

export function useTryAgain(result: TryAgainResult, retry: () => void) {
  const [state, setState] = useState(initialTryAgain);

  useEffect(() => {
    if (state.phase !== "trying" || state.startedAt == null) return;
    if (result === "pending") return;
    const elapsed = Date.now() - state.startedAt;
    const wait = result === "failed" ? Math.max(0, TRY_AGAIN_HOLD_MS - elapsed) : 0;
    const timer = setTimeout(() => {
      setState((current) => {
        const next = settleTryAgain(current, Date.now(), result);
        return next === current ? current : next;
      });
    }, wait);
    return () => clearTimeout(timer);
  }, [result, state]);

  useEffect(() => {
    if (!state.announcement) return;
    AccessibilityInfo.announceForAccessibility(state.announcement);
  }, [state.announcement]);

  return {
    label: tryAgainLabel(state),
    disabled: tryAgainDisabled(state),
    announcement: state.announcement,
    press() {
      setState(pressTryAgain(Date.now()));
      retry();
    },
  };
}

export function OfflineMapCard({
  scroll,
  tryLabel,
  tryDisabled,
  announcement,
  onShowList,
  onTryAgain,
}: {
  scroll: boolean;
  tryLabel: string;
  tryDisabled: boolean;
  announcement: string;
  onShowList?: () => void;
  onTryAgain: () => void;
}) {
  return (
    <View style={[styles.card, scroll ? styles.cardFill : null]}>
      <ScrollView
        style={scroll ? styles.textScroll : undefined}
        scrollEnabled={scroll}
        contentContainerStyle={styles.text}
      >
        <AppText
          kind="title2"
          accessibilityRole="header"
          color={colors.ink}
          style={breakStyle}
          {...breakProps}
        >
          {OFFLINE_HEADING}
        </AppText>
        <AppText kind="body" color={colors.ink} style={breakStyle} {...breakProps}>
          {OFFLINE_BODY}
        </AppText>
      </ScrollView>
      <View style={styles.dock}>
        <AppButton
          label={OFFLINE_SHOW_LIST}
          onPress={onShowList}
          accessibilityLabel={OFFLINE_SHOW_LIST}
          style={styles.button}
        />
        <AppButton
          label={tryLabel}
          tone="secondary"
          onPress={onTryAgain}
          disabled={tryDisabled}
          accessibilityLabel={OFFLINE_TRY_A11Y}
          style={styles.button}
        />
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.live}>
        {announcement}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: theme.radius.lg,
    borderWidth: 2,
    borderColor: colors.ink,
    padding: theme.space.lg,
    gap: theme.space.md,
    maxHeight: "100%",
  },
  cardFill: {
    flex: 1,
    minHeight: 0,
  },
  textScroll: {
    flex: 1,
    minHeight: 0,
  },
  text: {
    gap: theme.space.md,
  },
  dock: {
    gap: theme.space.md,
  },
  button: {
    minHeight: 72,
    alignSelf: "stretch",
  },
  live: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
  },
});
