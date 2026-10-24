import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { plantNeighborLabel, plantPlaceLabel } from "@/data/plantSwipe";
import { theme } from "@/theme/theme";

export function PlantSwipeFooter({
  index,
  count,
  previousName,
  nextName,
  edgeNote,
  onPrevious,
  onNext,
}: {
  index: number;
  count: number;
  previousName: string | null;
  nextName: string | null;
  edgeNote: string | null;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <View style={styles.footer}>
      {edgeNote ? (
        <AppText accessibilityLiveRegion="polite" kind="title3" style={styles.note}>
          {edgeNote}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={previousName ? `Previous plant, ${previousName}` : "Previous plant"}
          accessibilityState={{ disabled: !previousName }}
          disabled={!previousName}
          onPress={onPrevious}
          style={[styles.button, !previousName ? styles.disabled : null]}
        >
          <AppText kind="button" numberOfLines={2} color={previousName ? theme.colors.ink : theme.colors.inkMuted}>
            {previousName ? plantNeighborLabel("previous", previousName) : "Previous"}
          </AppText>
        </Pressable>
        <AppText accessibilityLabel={`Plant ${plantPlaceLabel(index, count)}`} kind="title3" style={styles.place}>
          {plantPlaceLabel(index, count)}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nextName ? `Next plant, ${nextName}` : "Next plant"}
          accessibilityState={{ disabled: !nextName }}
          disabled={!nextName}
          onPress={onNext}
          style={[styles.button, !nextName ? styles.disabled : null]}
        >
          <AppText kind="button" numberOfLines={2} color={nextName ? theme.colors.ink : theme.colors.inkMuted}>
            {nextName ? plantNeighborLabel("next", nextName) : "Next"}
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    gap: theme.space.sm,
  },
  note: {
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.space.sm,
  },
  button: {
    flex: 1,
    minHeight: theme.size.button,
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  disabled: {
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.sandDeep,
  },
  place: {
    minWidth: 72,
    minHeight: theme.size.button,
    textAlign: "center",
    textAlignVertical: "center",
  },
});
