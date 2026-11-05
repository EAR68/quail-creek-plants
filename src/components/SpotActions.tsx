import { router, type Href } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { spotMapParams, USE_MY_LOCATION_LABEL, type SpotAction } from "@/data/plantSpots";
import { theme } from "@/theme/theme";

const unbroken = { hyphens: "none" } as unknown as { textAlign: "center" };

export function SpotActions({
  plantId,
  actions,
  note,
  showUseMyLocation,
  onUseMyLocation,
}: {
  plantId: string;
  actions: readonly SpotAction[];
  note: string | null;
  showUseMyLocation: boolean;
  onUseMyLocation: () => void;
}) {
  return (
    <View style={styles.block}>
      {note ? <AppText>{note}</AppText> : null}
      {actions.map((action) => (
        <Pressable
          key={action.kind}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={() => router.push({ pathname: "/map", params: spotMapParams(plantId, action) } as Href)}
          style={styles.button}
        >
          <AppText kind="button" style={[styles.label, unbroken]}>
            {action.label}
          </AppText>
        </Pressable>
      ))}
      {showUseMyLocation ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={USE_MY_LOCATION_LABEL}
          onPress={onUseMyLocation}
          style={styles.link}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={[styles.linkLabel, unbroken]}>
            {USE_MY_LOCATION_LABEL}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: theme.space.sm,
  },
  button: {
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  label: {
    textAlign: "center",
  },
  link: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
  },
  linkLabel: {
    textAlign: "center",
    textDecorationLine: "underline",
  },
});
