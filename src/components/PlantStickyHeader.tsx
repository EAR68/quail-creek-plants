import { Platform, Pressable, StyleSheet, View, type TextStyle } from "react-native";
import { router } from "expo-router";

import { AppText } from "@/components/ui";
import { readFontScale } from "@/components/fontScale";
import { plantHeaderChrome, scaledNameSize } from "@/data/plantPage";
import { theme } from "@/theme/theme";

const noHyphen = { hyphens: "none" } as unknown as TextStyle;

export function PlantStickyHeader({
  commonName,
  scientificName,
  scrolled,
}: {
  commonName: string;
  scientificName?: string;
  scrolled: boolean;
}) {
  const chrome = plantHeaderChrome(scrolled);
  const fontScale = Platform.OS === "web" ? readFontScale() : 1;
  return (
    <View style={scrolled ? styles.raised : null}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        style={[styles.back, { backgroundColor: theme.colors.sandDeep }]}
      >
        <AppText kind="button" color={theme.colors.ink} style={noHyphen}>
          ‹ Back
        </AppText>
      </Pressable>
      <AppText
        kind="title3"
        accessibilityRole="header"
        allowFontScaling
        maxFontSizeMultiplier={2}
        style={[styles.name, noHyphen, { fontSize: scaledNameSize(theme.fontSize.title3, chrome.nameScale, fontScale) }]}
        textBreakStrategy="simple"
        android_hyphenationFrequency="none"
      >
        {commonName}
      </AppText>
      {scientificName ? (
        <AppText
          kind="caption"
          color={theme.colors.inkMuted}
          allowFontScaling
          maxFontSizeMultiplier={2}
          style={[styles.scientific, noHyphen, { fontSize: scaledNameSize(theme.fontSize.caption, chrome.nameScale, fontScale) }]}
          textBreakStrategy="simple"
          android_hyphenationFrequency="none"
        >
          {scientificName}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  back: {
    minHeight: 56,
    minWidth: theme.size.minTap,
    alignSelf: "flex-start",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: "#EADBC2",
  },
  name: {
    fontWeight: theme.fontWeight.bold,
    marginTop: theme.space.sm,
  },
  scientific: {
    fontStyle: "italic",
  },
  raised: {
    ...theme.shadow.card,
  },
});
