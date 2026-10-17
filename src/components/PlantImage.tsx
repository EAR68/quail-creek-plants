import { Image } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { photoAssets } from "@/data/photoManifest";
import { theme } from "@/theme/theme";

export function PlantImage({
  file,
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
  if (asset == null) {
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
      source={asset}
      style={[styles.image, height ? { height, width: width ?? "100%" } : null]}
      contentFit="cover"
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
