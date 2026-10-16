import { StyleSheet, View } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppButton, AppText } from "@/components/ui";
import type { PlantView } from "@/data/types";
import { theme } from "@/theme/theme";

export function MapPreview({
  plant,
  onClose,
}: {
  plant: PlantView;
  onClose: () => void;
}) {
  const photo = plant.photos[0];
  return (
    <View style={styles.card} accessibilityRole="summary">
      <AppText kind="heading" accessibilityRole="header">
        {plant.commonName}
      </AppText>
      {plant.scientificName ? (
        <AppText accessibilityLabel={`Scientific name ${plant.scientificName}`}>
          {plant.scientificName}
        </AppText>
      ) : null}
      {photo ? (
        <PlantImage file={photo.file} thumb height={160} label={`${plant.commonName}, ${photo.caption}`} />
      ) : null}
      <AppButton
        label="Open this plant"
        href={{ pathname: "/plant/[id]", params: { id: plant.id } }}
        tone="terracotta"
        accessibilityLabel={`Open ${plant.commonName}`}
      />
      <AppButton label="Close preview" onPress={onClose} tone="quiet" />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.md,
    padding: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 3,
    borderColor: theme.colors.terracotta,
    backgroundColor: theme.colors.surface,
  },
});
