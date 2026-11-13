import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";

import { Screen } from "@/components/Screen";
import { AppText, BackBar } from "@/components/ui";
import { CODE_SEND_TIMEOUT, CODE_SEND_TIMEOUT_MS, resendCodeLabel } from "@/data/fieldCheck";
import { TEAM_SIGN_IN_INTRO, emailLooksValid, teamSignInStage } from "@/data/teamSignIn";
import { useTeamAuth } from "@/state/TeamAuth";
import { theme } from "@/theme/theme";

export default function TeamSignInScreen() {
  const team = useTeamAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resend = sentAt == null ? { enabled: false, label: "Send a new code" } : resendCodeLabel(sentAt, now);
  const stage = teamSignInStage(sentAt != null);

  useEffect(() => {
    if (sentAt == null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [sentAt]);

  function submitEmail() {
    if (!emailLooksValid(email) || busy) return;
    void send();
  }

  async function send() {
    setBusy(true);
    setError(null);
    const wait = CODE_SEND_TIMEOUT_MS;
    const timer = setTimeout(() => {
      setBusy(false);
      setError(CODE_SEND_TIMEOUT);
    }, wait);
    const message = await team.sendCode(email);
    clearTimeout(timer);
    setBusy(false);
    if (message) setError(message);
    else {
      setError(null);
      setSentAt(Date.now());
    }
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
      <AppText>{TEAM_SIGN_IN_INTRO}</AppText>
      {stage.email ? (
        <>
          <AppText kind="title3">Email</AppText>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={() => submitEmail()}
            accessibilityLabel="Email"
            style={styles.field}
          />
        </>
      ) : null}
      {stage.sentLine ? <AppText style={styles.sent}>Code sent. Check your email.</AppText> : null}
      {stage.codeField ? (
        <>
          <AppText kind="title3">6-digit code</AppText>
          <TextInput
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
            autoFocus
            accessibilityLabel="6-digit code"
            maxLength={6}
            style={styles.field}
          />
        </>
      ) : null}
      {error ? (
        <View accessibilityRole="alert" style={styles.error}>
          <AppText>{error}</AppText>
        </View>
      ) : null}
      {stage.sendCode ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Send code" disabled={!emailLooksValid(email) || busy} onPress={() => submitEmail()} style={styles.send}>
          <AppText kind="button" color={theme.colors.onColor}>{busy ? "Sending…" : "Send code"}</AppText>
        </Pressable>
      ) : null}
      {stage.signIn ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Sign in" disabled={busy} onPress={() => void verify()} style={styles.signIn}>
          <AppText kind="button" color={theme.colors.onColor}>Sign in</AppText>
        </Pressable>
      ) : null}
      {stage.resend ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={resend.label}
          disabled={!resend.enabled || busy}
          onPress={() => {
            if (!resend.enabled) return;
            void send();
          }}
          style={styles.secondary}
        >
          <AppText kind="button" color={resend.enabled ? theme.colors.saguaro : theme.colors.inkMuted}>{resend.label}</AppText>
        </Pressable>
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
  send: {
    minHeight: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
    alignItems: "center",
    justifyContent: "center",
  },
  signIn: {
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
