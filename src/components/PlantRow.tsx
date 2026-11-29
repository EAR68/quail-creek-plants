import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type TextProps, type TextStyle } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText, FavoriteButton } from "@/components/ui";
import { STACKED_TITLE_INSET, type ListCardTier } from "@/components/largeType";
import { distanceLabel } from "@/data/distance";
import { listSpotLine } from "@/data/listSpotLine";
import { loggedSpotCount } from "@/data/plantSpots";
import { shortScientificName } from "@/data/text";
import type { PlantView } from "@/data/types";
import { useFavorites } from "@/state/AppState";
import { categoryThumb, theme } from "@/theme/theme";

const unbroken: Pick<TextProps, "textBreakStrategy" | "android_hyphenationFrequency"> = {
  textBreakStrategy: "simple",
  android_hyphenationFrequency: "none",
};

const noHyphen = { hyphens: "none" } as TextStyle;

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
  tier = "A",
}: {
  plant: PlantView;
  meters?: number;
  onPress?: () => void;
  onOpen?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  compact?: boolean;
  /** Screen-wide large-type tier. B stacks the photo so a title word is never split. */
  tier?: ListCardTier;
}) {
  const favorites = useFavorites();
  const photo = plant.photos[0];
  const scientific = plant.scientificName ? shortScientificName(plant.scientificName) : undefined;
  const distance = typeof meters === "number" ? distanceLabel(meters) : undefined;
  const spotLine = listSpotLine(distance, loggedSpotCount(plant.locations));
  const label = [plant.commonName, scientific, spotLine.accessibilityLabel, "View"].filter(Boolean).join(", ");
  const stacked = tier === "B";
  const [heroWidth, setHeroWidth] = useState(0);
  const thumb = (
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
  );
  const hero = (
    <View
      style={[styles.hero, { backgroundColor: categoryThumb[plant.category ?? ""] ?? theme.colors.sandDeep }]}
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width);
        setHeroWidth((current) => (current === next ? current : next));
      }}
    >
      {photo && heroWidth > 0 ? (
        <PlantImage
          file={photo.file}
          remoteUri={photo.remoteUri}
          label={photo.caption}
          width={heroWidth}
          height={Math.round((heroWidth * 9) / 16)}
        />
      ) : (
        <View style={styles.heroPlaceholder} />
      )}
    </View>
  );
  const body = (
    <>
      {stacked ? hero : thumb}
      <View style={[styles.copy, stacked ? styles.copyStacked : null]}>
        <AppText kind="title3" {...unbroken} style={styles.name}>
          {plant.commonName}
        </AppText>
        {scientific ? (
          <AppText kind="caption" color={theme.colors.inkMuted} {...unbroken} style={styles.italic}>
            {scientific}
          </AppText>
        ) : null}
        {spotLine.text ? (
          <AppText kind="caption" color={theme.colors.sky} {...unbroken}>
            📍 {spotLine.text}
          </AppText>
        ) : null}
        <AppText kind="caption" color={theme.colors.saguaro} {...unbroken} style={styles.view}>
          View
        </AppText>
      </View>
    </>
  );

  return (
    <View
      testID={`plant-row-${plant.id}`}
      onLayout={onLayout}
      style={[styles.row, compact && !stacked ? styles.rowCompact : null, stacked ? styles.rowStacked : null]}
    >
      {onPress ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={stacked ? styles.mainStacked : styles.main}>
          {body}
        </Pressable>
      ) : onOpen ? (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onOpen} style={stacked ? styles.mainStacked : styles.main}>
          {body}
        </Pressable>
      ) : (
        <Link href={{ pathname: "/plant/[id]", params: { id: plant.id } }} asChild>
          <Pressable accessibilityRole="button" accessibilityLabel={label} style={stacked ? styles.mainStacked : styles.main}>
            {body}
          </Pressable>
        </Link>
      )}
      <View style={stacked ? styles.saveStacked : null}>
        <FavoriteButton
          saved={favorites.isSaved(plant.id)}
          plantName={plant.commonName}
          onPress={() => favorites.toggle(plant.id)}
        />
      </View>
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
  name: noHyphen,
  rowStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 0,
    padding: 0,
    overflow: "hidden",
  },
  saveStacked: {
    alignSelf: "flex-end",
    marginRight: theme.space.md,
    marginBottom: theme.space.md,
  },
  mainStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    minHeight: theme.size.minTap,
    gap: 0,
  },
  hero: {
    width: "100%",
    overflow: "hidden",
    borderTopLeftRadius: theme.radius.lg,
    borderTopRightRadius: theme.radius.lg,
  },
  heroPlaceholder: {
    width: "100%",
    aspectRatio: 16 / 9,
  },
  copyStacked: {
    paddingVertical: theme.space.md,
    paddingHorizontal: STACKED_TITLE_INSET,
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
