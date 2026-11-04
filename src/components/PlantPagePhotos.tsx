import { useState } from "react";
import { Pressable, StyleSheet, View, type TextStyle } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText } from "@/components/ui";
import { bestPlantPhoto, photosBySpotLine, spotPlaceHeading, spotPreviewTiles } from "@/data/plantPage";
import type { OrderedSpot, SpotPhoto } from "@/data/spotGroups";
import { theme } from "@/theme/theme";

const noHyphen = { hyphens: "none" } as unknown as TextStyle;

export function PlantPagePhotos({
  photos,
  spots,
}: {
  photos: readonly SpotPhoto[];
  spots: readonly OrderedSpot[];
}) {
  const hero = bestPlantPhoto(photos);
  const line = photosBySpotLine(spots.length, photos.length);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <View style={styles.block}>
      {hero ? (
        <PlantImage file={hero.file} remoteUri={hero.remoteUri} label={hero.caption} />
      ) : null}
      <View style={styles.rule} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText kind="title3" accessibilityRole="header" style={noHyphen}>
        Photos by spot
      </AppText>
      <AppText accessibilityLabel={line.accessibilityLabel} style={noHyphen}>
        {line.text}
      </AppText>
      {spots.map((spot) => {
        const mine = photos.filter((photo) => photo.locationId === spot.id);
        const tiles = spotPreviewTiles(mine, hero?.file ?? null);
        const shown = open[spot.number] ? mine.filter((photo) => photo.file !== hero?.file) : tiles.thumbs;
        return (
          <View key={spot.id} style={styles.group}>
            <View style={styles.heading}>
              <View accessibilityLabel={`Spot ${spot.number}`} style={styles.pin}>
                <AppText kind="caption" color={theme.colors.onColor} style={styles.pinText}>
                  {String(spot.number)}
                </AppText>
              </View>
              <AppText kind="title3" accessibilityRole="header" style={[styles.headingText, noHyphen]}>
                {spotPlaceHeading(spot)}
              </AppText>
            </View>
            <View style={styles.tiles}>
              {shown.map((photo) => (
                <View key={photo.file} style={styles.thumb}>
                  <PlantImage file={photo.file} remoteUri={photo.remoteUri} label={photo.caption} height={96} width={96} />
                </View>
              ))}
              {!open[spot.number] && tiles.moreLabel ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={tiles.moreLabel}
                  onPress={() => setOpen((current) => ({ ...current, [spot.number]: true }))}
                  style={styles.more}
                >
                  <AppText kind="button" color={theme.colors.saguaro} style={noHyphen}>
                    {tiles.moreLabel}
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: theme.space.md,
  },
  rule: {
    height: 1,
    backgroundColor: theme.colors.line,
  },
  group: {
    gap: theme.space.sm,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
    minHeight: theme.size.minTap,
  },
  headingText: {
    flex: 1,
    fontWeight: theme.fontWeight.bold,
  },
  pin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.terracotta,
    borderWidth: 3,
    borderColor: theme.colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  pinText: {
    fontWeight: theme.fontWeight.bold,
  },
  tiles: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
  },
  thumb: {
    width: 96,
    height: 96,
    overflow: "hidden",
    borderRadius: theme.radius.md,
  },
  more: {
    width: 96,
    minHeight: theme.size.minTap,
    height: 96,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sandDeep,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.sm,
  },
});
