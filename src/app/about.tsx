import Constants from "expo-constants";
import { StyleSheet, View } from "react-native";

import { appVersionLabel } from "@/components/appVersion";
import { openLink } from "@/components/FormattedText";
import { Screen } from "@/components/Screen";
import { AppButton, AppText, BackBar } from "@/components/ui";
import { theme } from "@/theme/theme";

const EMAIL = "plants@quailcreek.example";

export default function AboutScreen() {
  return (
    <Screen header={<BackBar label="Back" />} landmark="About This App">
      <AppText kind="title1" accessibilityRole="header">
        About This App
      </AppText>
      <View style={styles.card}>
        <AppText kind="title3" accessibilityRole="header">
          Quail Creek Wonder
        </AppText>
        <AppText kind="bodyLarge">Every walk, a little more wonder.</AppText>
        <AppText>
          A guide to the native and desert-adapted plants around Quail Creek, a 55+ community in
          Green Valley, Arizona. It helps you name the plants you see on a walk.
        </AppText>
      </View>
      <View style={styles.card}>
        <AppText kind="title3" accessibilityRole="header">
          Plant information
        </AppText>
        <AppText>
          The facts are saved on your phone, so you can read them without internet. Never eat a
          wild plant without expert confirmation. The street map needs a connection. If you are
          offline, the lists still work.
        </AppText>
      </View>
      <View style={styles.card}>
        <AppText kind="title3" accessibilityRole="header">
          Photos
        </AppText>
        <AppText>Photos by Eric Rosenberg.</AppText>
      </View>
      <View style={styles.card}>
        <AppText kind="title3" accessibilityRole="header">
          Your privacy
        </AppText>
        <AppText>
          The app is free. There is no account, no ads, and no tracking. It does not collect
          anything from you. Saved plants stay on this phone. If you tap “Use my location” or
          “Center on me,” you can say no. The app still works. If you say yes, that location stays
          on your phone. It is not saved.
        </AppText>
      </View>
      <View style={styles.card}>
        <AppText kind="title3" accessibilityRole="header">
          Text size
        </AppText>
        <AppText>This app follows your phone text size setting.</AppText>
      </View>
      <AppButton
        label="✉️ Send feedback"
        accessibilityLabel="Send feedback"
        onPress={() => void openLink(`mailto:${EMAIL}`)}
      />
      <AppText selectable kind="body">
        {EMAIL}
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        That email address is a placeholder. It is not a real mailbox yet.
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        Street map © OpenStreetMap contributors, via OpenFreeMap.
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        {appVersionLabel(Constants.expoConfig?.version ?? "1.0.1", Constants.expoConfig?.android?.versionCode ?? 4)}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: theme.space.sm,
    padding: theme.space.md,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.surface,
    ...theme.shadow.card,
  },
});
