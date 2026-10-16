import { StyleSheet, View } from "react-native";

import { AppButton, AppText } from "@/components/ui";
import { monthName } from "@/data/lookCloser";
import type { PlantView } from "@/data/types";
import { theme } from "@/theme/theme";

export function LookCloserCard({
  plant,
  prompt,
  month,
}: {
  plant: PlantView;
  prompt: string;
  month: number;
}) {
  const name = monthName(month) ?? "this month";
  return (
    <View style={styles.card} accessibilityRole="summary">
      <AppText kind="caption" color={theme.colors.terracotta} style={styles.eyebrow}>
        🔍 LOOK CLOSER · {name.toUpperCase()}
      </AppText>
      <AppText>
        {plant.commonName}. {prompt}
      </AppText>
      <AppButton
        label="See where"
        tone="secondary"
        href={{ pathname: "/plant/[id]", params: { id: plant.id } }}
        accessibilityLabel={`See where to find ${plant.commonName}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    padding: theme.space.md,
    paddingLeft: theme.space.lg,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sandDeep,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.terracotta,
  },
  eyebrow: {
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.5,
  },
});
