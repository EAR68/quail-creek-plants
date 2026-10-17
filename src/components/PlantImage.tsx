import { Image } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { photoAssets } from "@/data/photoManifest";
import { theme } from "@/theme/theme";

export function isPlaceholderPhoto(filename: string): boolean {
  return photoAssets[filename]?.placeholder ?? true;
}

export function PlantImage({
  file,
  thumb = false,
  label,
  height,
  width,
  decorative = false,
}: {
  file: string;
  thumb?: boolean;
  label: string;
  height?: number;
  width?: number;
  decorative?: boolean;
}) {
  const asset = photoAssets[file];
  const name = decorative ? "" : label;
  if (!asset) {
    return (
      <View
        style={[styles.missing, height ? { height } : null]}
        accessibilityElementsHidden={decorative}
        importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}
        accessibilityLabel={name || undefined}
      >
        <AppText style={styles.missingText}>Picture not here yet</AppText>
      </View>
    );
  }
  return (
    <Image
      source={thumb ? asset.thumb : asset.full}
      style={[styles.image, height ? { height, width: width ?? "100%" } : null]}
      contentFit={thumb ? "cover" : "contain"}
      alt={name}
      accessible={!decorative}
      accessibilityLabel={name}
      accessibilityRole={decorative || Platform.OS === "web" ? undefined : "image"}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no-hide-descendants" : "yes"}
    />
  );
}

const styles = StyleSheet.create({
  image: {
    width: "100%",
    height: 220,
    backgroundColor: theme.colors.sandDeep,
  },
  missing: {
    width: "100%",
    height: 220,
    backgroundColor: theme.colors.sandDeep,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  missingText: {
    textAlign: "center",
  },
});
