import * as Application from "expo-application";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";

import { appVersionLabel, installedAppVersion } from "@/components/appVersion";
import { EMAIL_INSET, emailLinkText } from "@/components/emailLink";
import { openLink } from "@/components/FormattedText";
import { Screen } from "@/components/Screen";
import { AppButton, AppText, BackBar } from "@/components/ui";
import { signedInAs } from "@/data/fieldCheck";
import { useTeamAuth } from "@/state/TeamAuth";
import { theme } from "@/theme/theme";

const EMAIL = "quailcreekwonder@gmail.com";

export default function AboutScreen() {
  const team = useTeamAuth();
  const [askSignOut, setAskSignOut] = useState(false);
  const installed = installedAppVersion(
    Application.nativeApplicationVersion,
    Application.nativeBuildVersion,
    Platform.OS,
  );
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
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={EMAIL}
        onPress={() => void openLink(`mailto:${EMAIL}`)}
        style={styles.email}
      >
        <AppText kind="body" style={{ paddingLeft: EMAIL_INSET }}>
          {emailLinkText(EMAIL)}
        </AppText>
      </Pressable>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        Street map © OpenStreetMap contributors, via OpenFreeMap.
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        {appVersionLabel(installed.version, installed.build)}
      </AppText>
      <View style={styles.teamDivider} />
      {team.signedIn ? (
        <View style={styles.signedIn}>
          <AppText color={theme.colors.inkMuted}>{signedInAs(team.displayName)}</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign out"
            onPress={() => setAskSignOut(true)}
            style={styles.signOut}
          >
            <AppText style={styles.signOutLabel} color={theme.colors.terracotta}>Sign out</AppText>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Team sign-in"
          onPress={() => router.push("/team-sign-in")}
          style={styles.teamRow}
        >
          <AppText color={theme.colors.teamSignInLabel}>Team sign-in</AppText>
          <AppText color={theme.colors.teamSignInLabel}>›</AppText>
        </Pressable>
      )}
      <Modal visible={askSignOut} transparent animationType="fade" onRequestClose={() => setAskSignOut(false)}>
        <View style={styles.modal}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <AppText kind="title3">Sign out of team tools?</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => setAskSignOut(false)} style={styles.dialogButton}>
              <AppText style={styles.dialogLabel}>Cancel</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              onPress={() => {
                setAskSignOut(false);
                void team.signOut();
              }}
              style={styles.dialogButton}
            >
              <AppText style={styles.dialogLabel} color={theme.colors.terracotta}>Sign out</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
      <View style={{ height: theme.size.tabBar + theme.space.xl }} />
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
  email: {
    minHeight: 48,
    justifyContent: "center",
  },
  teamDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginTop: theme.space.lg,
  },
  signedIn: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: theme.space.sm,
  },
  teamRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  signOut: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: theme.space.lg,
  },
  signOutLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
  modal: {
    flex: 1,
    justifyContent: "center",
    padding: theme.space.lg,
    backgroundColor: "rgba(31,26,23,0.45)",
  },
  dialog: {
    gap: theme.space.md,
    padding: theme.space.lg,
    borderRadius: theme.radius.lg,
    backgroundColor: theme.colors.sand,
    borderWidth: 2,
    borderColor: theme.colors.ink,
  },
  dialogButton: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
  },
  dialogLabel: {
    fontSize: 16,
    fontWeight: "700",
  },
});
