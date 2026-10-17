import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { locationStrip, type LocationPhase } from "@/data/locationStrip";
import { theme } from "@/theme/theme";

export function LocationStrip({
  phase,
  onAsk,
}: {
  phase: LocationPhase;
  onAsk: () => void;
}) {
  const strip = locationStrip(phase);
  return (
    <View style={styles.wrap}>
      <View style={styles.messageRow}>
        {phase === "asking" ? <ActivityIndicator color={theme.colors.saguaro} /> : null}
        <AppText style={styles.message}>{strip.message}</AppText>
      </View>
      {strip.action === "ask" && strip.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strip.actionLabel}
          onPress={onAsk}
          style={styles.button}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.buttonText}>
            {strip.actionLabel}
          </AppText>
        </Pressable>
      ) : null}
      {strip.action === "settings" && strip.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strip.actionLabel}
          onPress={() => void Linking.openSettings()}
          style={styles.button}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.buttonText}>
            {strip.actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: theme.space.sm,
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  message: {
    flex: 1,
  },
  button: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  buttonText: {
    textAlign: "center",
  },
});
