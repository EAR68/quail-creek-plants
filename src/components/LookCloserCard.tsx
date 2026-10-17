import { StyleSheet, View } from "react-native";

import { calloutBody } from "@/components/calloutText";
import { AppButton, AppText } from "@/components/ui";
import type { PlantView } from "@/data/types";
import { theme } from "@/theme/theme";

export function LookCloserCard({
  plant,
  prompt,
}: {
  plant: PlantView;
  prompt: string;
  month?: number;
}) {
  return (
    <View style={styles.card}>
      <AppText style={styles.eyebrow}>🔍 LOOK CLOSER</AppText>
      <AppText>
        {plant.commonName}. {calloutBody(prompt)}
      </AppText>
      <AppButton
        label="See where"
        tone="secondary"
        href={{ pathname: "/map", params: { plant: plant.id } }}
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
