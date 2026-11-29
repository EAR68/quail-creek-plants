import { Link } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { PlantImage } from "@/components/PlantImage";
import { AppText, Badge } from "@/components/ui";
import { categoryChipLabel } from "@/data/filters";
import type { PlantView } from "@/data/types";
import { colors } from "@/theme/colors";

export function PlantLink({
  plant,
  detail,
  number,
  layout = "row",
}: {
  plant: PlantView;
  detail?: string;
  number?: number;
  layout?: "row" | "grid";
}) {
  const photo = plant.photos[0];
  const label = [
    number ? `Number ${number}` : "",
    plant.commonName,
    plant.category ? categoryChipLabel(plant.category) : "",
    plant.nativeLabel,
    detail ?? "",
    "Open plant details",
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Link href={{ pathname: "/plant/[id]", params: { id: plant.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          layout === "grid" ? styles.gridCard : styles.card,
          pressed && styles.pressed,
        ]}
      >
        <View style={layout === "grid" ? styles.gridThumb : styles.thumb}>
          {photo ? (
            <PlantImage
              file={photo.file}
              remoteUri={photo.remoteUri}
              thumb
              label={photo.caption}
              height={layout === "grid" ? 160 : 96}
            />
          ) : (
            <View style={styles.thumbMissing} />
          )}
          {number ? (
            <View style={styles.number}>
              <AppText color={colors.white} style={styles.numberText}>
                {number}
              </AppText>
            </View>
          ) : null}
        </View>
        <View style={styles.copy}>
          <AppText kind="heading" style={styles.name}>
            {plant.commonName}
          </AppText>
          <View style={styles.badges}>
            {plant.category ? <Badge label={categoryChipLabel(plant.category)} tone="sand" /> : null}
            <Badge label={plant.nativeLabel} tone={plant.native ? "sage" : "terracotta"} />
          </View>
          {detail ? <AppText>{detail}</AppText> : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 112,
    flexDirection: "row",
    gap: 12,
    padding: 10,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    alignItems: "center",
  },
  pressed: {
    backgroundColor: colors.sandDeep,
  },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.sandDeep,
  },
  thumbMissing: {
    flex: 1,
    backgroundColor: colors.sandDeep,
  },
  gridCard: {
    minHeight: 48,
    gap: 10,
    padding: 10,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
  },
  gridThumb: {
    height: 160,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: colors.sandDeep,
  },
  number: {
    position: "absolute",
    left: 6,
    top: 6,
    minWidth: 32,
    minHeight: 32,
    borderRadius: 16,
    backgroundColor: colors.ink,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  numberText: {
    fontWeight: "800",
    fontSize: 18,
    lineHeight: 22,
  },
  copy: {
    flex: 1,
    gap: 8,
  },
  name: {
    fontSize: 22,
    lineHeight: 28,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
});
