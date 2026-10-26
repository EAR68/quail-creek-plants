import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { AppText } from "@/components/ui";
import { SAVED_PLANTS_NOTE } from "@/services/stagingCatalog";
import { useCatalog } from "@/state/CatalogProvider";
import { theme } from "@/theme/theme";

export function SavedPlantsNote({ style }: { style?: StyleProp<ViewStyle> }) {
  const { savedNote } = useCatalog();
  if (!savedNote) return null;
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={SAVED_PLANTS_NOTE}
      accessibilityLiveRegion="polite"
      style={[styles.note, style]}
    >
      <AppText kind="caption" color={theme.colors.inkMuted}>
        {SAVED_PLANTS_NOTE}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.sandDeep,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.xs,
  },
});
