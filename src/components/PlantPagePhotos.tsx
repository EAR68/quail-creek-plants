import { Pressable, StyleSheet, View, type TextStyle } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText } from "@/components/ui";
import { readFontScale } from "@/components/fontScale";
import { bestPlantPhoto, moreTileSize, plantSpotPhotoGroups, spotPinDiameter } from "@/data/plantPage";
import type { OrderedSpot, SpotPhoto } from "@/data/spotGroups";
import { theme } from "@/theme/theme";

const noHyphen = { hyphens: "none" } as unknown as TextStyle;

export function PlantPagePhotos({
  photos,
  spots,
  onOpenPhoto,
}: {
  photos: readonly SpotPhoto[];
  spots: readonly OrderedSpot[];
  onOpenPhoto?: (file: string) => void;
}) {
  const model = plantSpotPhotoGroups(spots, photos);
  const pageHero = bestPlantPhoto(photos);
  const fontScale = readFontScale();
  const pin = spotPinDiameter(fontScale);
  const tile = moreTileSize(fontScale, theme.lineHeight.bodyLarge);
  return (
    <View style={styles.block}>
      {pageHero ? (
        <PlantImage file={pageHero.file} remoteUri={pageHero.remoteUri} label={pageHero.caption} />
      ) : null}
      <View style={styles.rule} accessibilityElementsHidden importantForAccessibility="no" />
      <AppText kind="title3" accessibilityRole="header" style={noHyphen}>
        Photos by spot
      </AppText>
      <AppText accessibilityLabel={model.line.accessibilityLabel} style={noHyphen}>
        {model.line.text}
      </AppText>
      {model.groups.map((group) => {
        const shown = group.thumbs;
        return (
          <View key={group.id} style={styles.group}>
            <View style={styles.heading}>
              {group.number != null ? (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  accessible={false}
                  style={[styles.pin, { width: pin, height: pin, borderRadius: pin / 2 }]}
                >
                  <AppText
                    allowFontScaling={false}
                    accessible={false}
                    color={theme.colors.onColor}
                    style={[styles.pinText, { fontSize: Math.max(14, Math.round(pin * 0.4)) }]}
                  >
                    {String(group.number)}
                  </AppText>
                </View>
              ) : null}
              <AppText kind="title3" accessibilityRole="header" style={[styles.headingText, noHyphen]}>
                {group.heading}
              </AppText>
            </View>
            <View style={styles.tiles}>
              {shown.map((photo) => (
                <Pressable
                  key={photo.file}
                  accessibilityRole="button"
                  accessibilityLabel={photo.caption || "Photo"}
                  onPress={() => onOpenPhoto?.(photo.file)}
                  style={styles.thumb}
                >
                  <PlantImage file={photo.file} remoteUri={photo.remoteUri} label={photo.caption} height={96} width={96} />
                </Pressable>
              ))}
              {group.seePhoto ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="See photo"
                  onPress={() => onOpenPhoto?.(group.seePhoto?.file ?? "")}
                  style={styles.thumb}
                >
                  <PlantImage
                    file={group.seePhoto.file}
                    remoteUri={group.seePhoto.remoteUri}
                    label="See photo"
                    height={96}
                    width={96}
                  />
                </Pressable>
              ) : null}
              {group.moreLabel ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={group.moreLabel}
                  onPress={() => onOpenPhoto?.(group.photos[group.thumbs.length]?.file ?? group.photos[0]?.file ?? "")}
                  style={[styles.more, tile]}
                >
                  <AppText kind="button" color={theme.colors.saguaro} style={noHyphen}>
                    {group.moreLabel}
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
    alignItems: "flex-start",
    gap: theme.space.sm,
  },
  headingText: {
    flex: 1,
    fontWeight: theme.fontWeight.bold,
  },
  pin: {
    minWidth: 32,
    minHeight: 32,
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
    minWidth: theme.size.minTap,
    minHeight: theme.size.minTap,
    overflow: "hidden",
    borderRadius: theme.radius.md,
  },
  more: {
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sandDeep,
    alignItems: "center",
    justifyContent: "center",
    padding: theme.space.sm,
  },
});
