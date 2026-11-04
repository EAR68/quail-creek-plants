import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";

import { AppText } from "@/components/ui";
import type { spotSheetModel } from "@/data/spotGroups";
import { theme } from "@/theme/theme";

const unbroken = { hyphens: "none" } as unknown as { textAlign: "center" };

type Sheet = ReturnType<typeof spotSheetModel>;

export function SpotSheet({
  model,
  onGo,
  onOpen,
  onList,
  onPick,
  onAll,
  onLayout,
}: {
  model: Sheet;
  onGo: (spot: number) => void;
  onOpen: (spot: number) => void;
  onList: () => void;
  onPick: (spot: number) => void;
  onAll: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const selected = model.openButton ? Number(model.openButton.match(/Spot (\d+)/)?.[1] ?? 0) : 0;
  return (
    <View onLayout={onLayout} style={styles.sheet}>
      {model.prompt ? <AppText>{model.prompt}</AppText> : null}
      {model.summary ? (
        <AppText kind="title3" accessibilityRole="header">
          {model.summary}
        </AppText>
      ) : null}
      {model.closest ? (
        <View style={[styles.row, model.stacked && styles.stacked]}>
          <AppText style={styles.rowText}>{model.closest.label}</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${model.closest.go}, ${model.closest.label}`}
            onPress={() => onGo(model.closest!.number)}
            style={[styles.button, model.stacked && styles.full]}
          >
            <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
              {model.closest.go}
            </AppText>
          </Pressable>
        </View>
      ) : null}
      {model.rows.map((row) => (
        <View key={row.number} style={[styles.row, model.stacked && styles.stacked]}>
          <AppText style={styles.rowText}>{row.label}</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${row.go}, ${row.label}`}
            onPress={() => onGo(row.number)}
            style={[styles.button, model.stacked && styles.full]}
          >
            <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
              {row.go}
            </AppText>
          </Pressable>
        </View>
      ))}
      {model.listButton ? (
        <Pressable accessibilityRole="button" accessibilityLabel={model.listButton} onPress={onList} style={styles.button}>
          <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
            {model.listButton}
          </AppText>
        </Pressable>
      ) : null}
      {model.openButton ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={model.openButton}
          onPress={() => onOpen(model.selectedNumber ?? selected)}
          style={styles.button}
        >
          <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
            {model.openButton}
          </AppText>
        </Pressable>
      ) : null}
      {model.previous || model.next ? (
        <View style={styles.neighbors} accessibilityLabel={model.neighbors ?? undefined}>
          {model.previous ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`‹ Spot ${model.previous}`} onPress={() => onPick(model.previous!)} style={styles.button}>
              <AppText kind="button" color={theme.colors.onColor} style={unbroken}>{`‹ Spot ${model.previous}`}</AppText>
            </Pressable>
          ) : null}
          {model.next ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Spot ${model.next} ›`} onPress={() => onPick(model.next!)} style={styles.button}>
              <AppText kind="button" color={theme.colors.onColor} style={unbroken}>{`Spot ${model.next} ›`}</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {model.showAllSpots ? (
        <Pressable accessibilityRole="button" accessibilityLabel={model.showAllSpots} onPress={onAll} style={styles.button}>
          <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
            {model.showAllSpots}
          </AppText>
        </Pressable>
      ) : null}
      {model.allSpots ? (
        <Pressable accessibilityRole="button" accessibilityLabel={model.allSpots} onPress={onAll} style={styles.button}>
          <AppText kind="button" color={theme.colors.onColor} style={unbroken}>
            {model.allSpots}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: theme.space.sm,
    padding: theme.space.md,
    backgroundColor: theme.colors.sand,
    borderTopWidth: 1,
    borderTopColor: theme.colors.line,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  stacked: {
    flexDirection: "column",
    alignItems: "stretch",
  },
  rowText: {
    flex: 1,
  },
  neighbors: {
    flexDirection: "row",
    gap: theme.space.sm,
  },
  button: {
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
  },
  full: {
    alignSelf: "stretch",
  },
});
