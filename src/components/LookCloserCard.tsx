import { StyleSheet, View } from "react-native";

import { lookCloserBody } from "@/components/calloutText";
import { AppButton, AppText } from "@/components/ui";
import { seeAllLabel, spotMapParams, visibleSpots } from "@/data/plantSpots";
import type { PlantView } from "@/data/types";
import { theme } from "@/theme/theme";

export function LookCloserCard({
  plant,
  prompt,
  onPlantPage = false,
  showWhere = true,
}: {
  plant: PlantView;
  prompt: string;
  month?: number;
  onPlantPage?: boolean;
  showWhere?: boolean;
}) {
  const count = visibleSpots(plant.locations).length;
  const whereLabel = count > 1 ? seeAllLabel(count) : "See where";
  const where = spotMapParams(
    plant.id,
    count > 1 ? { kind: "all", label: whereLabel } : { kind: "where", label: "See where", spot: 1 },
  );
  return (
    <View style={styles.card}>
      <AppText style={styles.eyebrow}>🔍 LOOK CLOSER</AppText>
      <AppText>{lookCloserBody(plant.commonName, prompt, { onPlantPage })}</AppText>
      {showWhere ? (
        <AppButton
          label={whereLabel}
          tone="secondary"
          href={{ pathname: "/map", params: where }}
          accessibilityLabel={`See where to find ${plant.commonName}`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    padding: theme.space.md,
    paddingLeft: theme.space.lg,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.lookCloserBg,
    borderLeftWidth: 4,
    borderLeftColor: theme.colors.saguaro,
  },
  eyebrow: {
    color: theme.colors.saguaro,
    fontSize: theme.fontSize.eyebrow,
    lineHeight: 20,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.4,
  },
});
