import { Pressable, StyleSheet, View } from "react-native";

import { readFontScale } from "@/components/fontScale";
import { AppText } from "@/components/ui";
import {
  plantButtonAccessLabel,
  plantButtonLabel,
  plantEdgeHint,
  plantFooterLayout,
  plantPlaceLabel,
} from "@/data/plantSwipe";
import { theme } from "@/theme/theme";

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
  const counterAbove = plantFooterLayout(readFontScale()).counterAbove;
  const place = (
    <View style={counterAbove ? styles.placeLine : styles.place}>
      <AppText accessibilityLabel={`Plant ${plantPlaceLabel(index, count)}`} kind="title3" style={styles.placeText}>
        {plantPlaceLabel(index, count)}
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
      style={[styles.button, counterAbove ? styles.buttonHalf : null, !previousName ? styles.disabled : null]}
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
      style={[styles.button, counterAbove ? styles.buttonHalf : null, !nextName ? styles.disabled : null]}
    >
      <AppText kind="button" style={styles.label} color={nextName ? theme.colors.ink : theme.colors.inkMuted}>
        {plantButtonLabel("next")}
      </AppText>
    </Pressable>
  );

  if (counterAbove) {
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
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: "50%",
    width: "50%",
  },
  disabled: {
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.sandDeep,
  },
  label: {
    textAlign: "center",
  },
  place: {
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    paddingHorizontal: theme.space.sm,
  },
});
