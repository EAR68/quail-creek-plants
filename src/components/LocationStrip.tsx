import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/ui";
import { locationStrip, type LocationPhase } from "@/data/locationStrip";
import { theme } from "@/theme/theme";

export function LocationStrip({
  phase,
  onAsk,
  onLocationSettingsReturned,
  hideAsk = false,
}: {
  phase: LocationPhase;
  onAsk: () => void;
  onLocationSettingsReturned: () => void;
  hideAsk?: boolean;
}) {
  const strip = locationStrip(phase);
  return (
    <View style={styles.wrap}>
      <View style={styles.messageRow}>
        {phase === "asking" ? <ActivityIndicator color={theme.colors.saguaro} /> : null}
        <AppText style={styles.message}>{strip.message}</AppText>
      </View>
      {!hideAsk && (strip.action === "ask" || strip.action === "retry") ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strip.actionLabel ?? "Try again"}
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
      {strip.action === "location-settings" && strip.actionLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={strip.actionLabel}
          onPress={() => {
            void openPhoneLocationSettings().then(() => onLocationSettingsReturned());
          }}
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

function openPhoneLocationSettings(): Promise<void> {
  if (Platform.OS === "android") {
    return Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS");
  }
  return Linking.openSettings();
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
