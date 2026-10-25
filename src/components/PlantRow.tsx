import { Link } from "expo-router";
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type TextStyle } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText, FavoriteButton } from "@/components/ui";
import { distanceLabel } from "@/data/distance";
import { shortScientificName } from "@/data/text";
import type { PlantView } from "@/data/types";
import { useFavorites } from "@/state/AppState";
import { categoryThumb, theme } from "@/theme/theme";

export function LocationDistanceBanner() {
  return (
    <View style={styles.banner}>
      <AppText>Turn on location for distance</AppText>
    </View>
  );
}

export function PlantRow({
  plant,
  meters,
  onPress,
  onOpen,
  onLayout,
  compact = false,
}: {
  plant: PlantView;
  meters?: number;
  onPress?: () => void;
  onOpen?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  compact?: boolean;
}) {
  const favorites = useFavorites();
  const photo = plant.photos[0];
  const scientific = plant.scientificName ? shortScientificName(plant.scientificName) : undefined;
  const distance = typeof meters === "number" ? distanceLabel(meters) : undefined;
  const label = [plant.commonName, scientific, distance, "View"].filter(Boolean).join(", ");
  const body = (
    <>
      <View
        style={[
          styles.thumb,
          compact ? styles.thumbCompact : null,
          { backgroundColor: categoryThumb[plant.category ?? ""] ?? theme.colors.sandDeep },
        ]}
      >
        {photo ? (
          <PlantImage
            file={photo.file}
            remoteUri={photo.remoteUri}
            thumb
            label={photo.caption}
            width={compact ? 40 : theme.size.listThumb}
            height={compact ? 40 : theme.size.listThumb}
          />
        ) : null}
      </View>
      <View style={styles.copy}>
        <AppText kind="title3" android_hyphenationFrequency="none" style={styles.name}>
          {plant.commonName}
        </AppText>
        {scientific ? (
          <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
            {scientific}
          </AppText>
        ) : null}
        {distance ? (
          <AppText kind="caption" color={theme.colors.sky}>
            📍 {distance}
          </AppText>
        ) : null}
        <AppText kind="caption" color={theme.colors.saguaro} style={styles.view}>
          View
        </AppText>
      </View>
    </>
  );

  return (
    <View testID={`plant-row-${plant.id}`} onLayout={onLayout} style={[styles.row, compact ? styles.rowCompact : null]}>
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.main}>
          {body}
        </Pressable>
      ) : onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onOpen} style={styles.main}>
          {body}
        </Pressable>
      ) : (
        <Link href={{ pathname: "/plant/[id]", params: { id: plant.id } }} asChild>
          <Pressable accessibilityRole="button" accessibilityLabel={label} style={styles.main}>
            {body}
          </Pressable>
        </Link>
      )}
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
  rowCompact: {
    minHeight: 56,
    paddingVertical: theme.space.xs,
  },
  thumbCompact: {
    width: 40,
    height: 40,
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
  name: {
    ...({ hyphens: "none" } as TextStyle),
  },
  italic: {
    fontStyle: "italic",
  },
  view: {
    textDecorationLine: "underline",
  },
  banner: {
    backgroundColor: theme.colors.sandDeep,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.md,
  },
});
