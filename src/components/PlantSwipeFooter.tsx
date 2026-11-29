import { Platform, Pressable, StyleSheet, useWindowDimensions, View, type TextStyle } from "react-native";

import { readFontScale } from "@/components/fontScale";
import { AppText } from "@/components/ui";
import { plantFooterChoice } from "@/data/plantFooter";
import {
  plantButtonAccessLabel,
  plantButtonLabel,
  plantCounterLabel,
  plantEdgeHint,
} from "@/data/plantSwipe";
import { theme } from "@/theme/theme";

const unbreakable: TextStyle = Platform.OS === "web" ? ({ hyphens: "none" } as TextStyle) : {};

export function PlantSwipeFooter({
  index,
  count,
  previousName,
  nextName,
  onPrevious,
  onNext,
}: {
  index: number;
  count: number;
  previousName: string | null;
  nextName: string | null;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const windowWidth = useWindowDimensions().width;
  const tier = plantFooterChoice(windowWidth, readFontScale(), index, count);
  const place = (
    <View style={tier === "row" ? styles.place : styles.placeLine}>
      <AppText accessibilityLabel={plantCounterLabel(index, count)} kind="title3" style={styles.placeText}>
        {plantCounterLabel(index, count)}
      </AppText>
    </View>
  );
  const previous = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={plantButtonAccessLabel("previous", previousName)}
      accessibilityHint={previousName ? undefined : plantEdgeHint("first")}
      accessibilityState={{ disabled: !previousName }}
      disabled={!previousName}
      onPress={onPrevious}
      style={[styles.button, tier === "split" ? styles.buttonHalf : null, tier === "stack" ? styles.buttonFull : null, !previousName ? styles.disabled : null]}
    >
      <AppText kind="button" style={styles.label} color={previousName ? theme.colors.ink : theme.colors.inkMuted}>
        {plantButtonLabel("previous")}
      </AppText>
    </Pressable>
  );
  const next = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={plantButtonAccessLabel("next", nextName)}
      accessibilityHint={nextName ? undefined : plantEdgeHint("last")}
      accessibilityState={{ disabled: !nextName }}
      disabled={!nextName}
      onPress={onNext}
      style={[styles.button, tier === "split" ? styles.buttonHalf : null, tier === "stack" ? styles.buttonFull : null, !nextName ? styles.disabled : null]}
    >
      <AppText kind="button" style={styles.label} color={nextName ? theme.colors.ink : theme.colors.inkMuted}>
        {plantButtonLabel("next")}
      </AppText>
    </Pressable>
  );

  if (tier === "stack") {
    return (
      <View style={styles.stacked}>
        {place}
        {previous}
        {next}
      </View>
    );
  }

  if (tier === "split") {
    return (
      <View style={styles.stacked}>
        {place}
        <View style={styles.halfRow}>
          {previous}
          {next}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      {previous}
      {place}
      {next}
    </View>
  );
}

const styles = StyleSheet.create({
  stacked: {
    gap: theme.space.sm,
  },
  placeLine: {
    alignItems: "center",
    justifyContent: "center",
  },
  placeText: {
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.space.sm,
  },
  halfRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.space.sm,
  },
  button: {
    flex: 1,
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  buttonHalf: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  buttonFull: {
    flexGrow: 0,
    width: "100%",
  },
  disabled: {
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.sandDeep,
  },
  label: {
    textAlign: "center",
    ...unbreakable,
  },
  place: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    paddingHorizontal: theme.space.sm,
  },
});
