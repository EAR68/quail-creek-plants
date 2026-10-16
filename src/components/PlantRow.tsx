import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText, FavoriteButton } from "@/components/ui";
import { distanceLabel } from "@/data/distance";
import { shortScientificName } from "@/data/text";
import type { PlantView } from "@/data/types";
import { useFavorites } from "@/state/AppState";
import { categoryThumb, theme } from "@/theme/theme";

export function PlantRow({
  plant,
  meters,
}: {
  plant: PlantView;
  meters?: number;
}) {
  const favorites = useFavorites();
  const photo = plant.photos[0];
  const scientific = plant.scientificName ? shortScientificName(plant.scientificName) : undefined;
  const distance = meters === undefined ? "Turn on location for distance" : distanceLabel(meters);
  const label = [plant.commonName, scientific, distance, "View"].filter(Boolean).join(", ");

  return (
    <View style={styles.row}>
      <Link href={{ pathname: "/plant/[id]", params: { id: plant.id } }} asChild>
        <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.main}>
          <View
            style={[
              styles.thumb,
              { backgroundColor: categoryThumb[plant.category ?? ""] ?? theme.colors.sandDeep },
            ]}
          >
            {photo ? (
              <PlantImage file={photo.file} thumb label="" height={theme.size.listThumb} decorative />
            ) : null}
          </View>
          <View style={styles.copy}>
            <AppText kind="title3">{plant.commonName}</AppText>
            {scientific ? (
              <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
                {scientific}
              </AppText>
            ) : null}
            <AppText kind="caption" color={meters === undefined ? theme.colors.inkMuted : theme.colors.sky}>
              📍 {distance}
            </AppText>
            <AppText kind="caption" color={theme.colors.saguaro} style={styles.view}>
              View
            </AppText>
          </View>
        </Pressable>
      </Link>
      <FavoriteButton
        saved={favorites.isSaved(plant.id)}
        plantName={plant.commonName}
        onPress={() => favorites.toggle(plant.id)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    minHeight: 96,
    padding: theme.space.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    ...theme.shadow.card,
  },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
    minHeight: theme.size.minTap,
  },
  thumb: {
    width: theme.size.listThumb,
    height: theme.size.listThumb,
    borderRadius: theme.radius.md,
    overflow: "hidden",
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  italic: {
    fontStyle: "italic",
  },
  view: {
    textDecorationLine: "underline",
  },
});
