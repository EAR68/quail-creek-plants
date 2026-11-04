import { Pressable, StyleSheet, View, type TextStyle } from "react-native";
import { router } from "expo-router";

import { AppText } from "@/components/ui";
import { plantHeaderChrome } from "@/data/plantPage";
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
  return (
    <View style={scrolled ? styles.raised : null}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        style={styles.back}
      >
        <AppText kind="button" color={theme.colors.ink} style={noHyphen}>
          ‹ Back
        </AppText>
      </Pressable>
      <AppText
        kind="title3"
        accessibilityRole="header"
        style={[styles.name, noHyphen, { fontSize: theme.fontSize.title3 * chrome.nameScale }]}
        textBreakStrategy="simple"
        android_hyphenationFrequency="none"
      >
        {commonName}
      </AppText>
      {scientificName ? (
        <AppText
          kind="caption"
          color={theme.colors.inkMuted}
          style={[styles.scientific, noHyphen, { fontSize: theme.fontSize.caption * chrome.nameScale }]}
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
    backgroundColor: theme.colors.surface,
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
