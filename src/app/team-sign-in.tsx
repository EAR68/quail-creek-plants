import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";

import { Screen } from "@/components/Screen";
import { AppText, BackBar } from "@/components/ui";
import { useTeamAuth } from "@/state/TeamAuth";
import { theme } from "@/theme/theme";

export default function TeamSignInScreen() {
  const team = useTeamAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    setError(null);
    const message = await team.sendCode(email);
    setBusy(false);
    if (message) setError(message);
    else setSent(true);
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const message = await team.verifyCode(email, code);
    setBusy(false);
    if (message) setError(message);
    else router.back();
  }

  return (
    <Screen header={<BackBar label="Back" />} landmark="Team sign-in">
      <AppText kind="title1" accessibilityRole="header">Team sign-in</AppText>
      <AppText>{"For volunteers who check plant spots. You don't need this to use the app."}</AppText>
      <AppText kind="title3">Email</AppText>
      <TextInput
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        accessibilityLabel="Email"
        style={styles.field}
      />
      {sent ? <AppText style={styles.sent}>Code sent. Check your email.</AppText> : null}
      <AppText kind="title3">6-digit code</AppText>
      <TextInput
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        accessibilityLabel="6-digit code"
        maxLength={6}
        style={styles.field}
      />
      {error ? (
        <View accessibilityRole="alert" style={styles.error}>
          <AppText>{error}</AppText>
        </View>
      ) : null}
      <AppText
        kind="button"
        accessibilityRole="button"
        onPress={() => void (sent ? verify() : send())}
        style={[styles.primary, busy && styles.busy]}
      >
        {sent ? "Sign in" : "Send code"}
      </AppText>
      {sent ? (
        <AppText kind="button" accessibilityRole="button" onPress={() => void send()} style={styles.secondary}>
          Send a new code
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    fontSize: theme.fontSize.bodyLarge,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
  },
  sent: { color: theme.colors.saguaro },
  error: {
    borderWidth: 2,
    borderColor: theme.colors.terracotta,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
  },
  primary: {
    minHeight: 60,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
    color: theme.colors.onColor,
    textAlign: "center",
    lineHeight: 60,
    overflow: "hidden",
  },
  secondary: {
    minHeight: 56,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    color: theme.colors.saguaro,
    textAlign: "center",
    lineHeight: 56,
    overflow: "hidden",
  },
  busy: { opacity: 0.6 },
});
