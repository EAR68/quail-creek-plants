import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { router } from "expo-router";

import { Screen } from "@/components/Screen";
import { AppText, BackBar } from "@/components/ui";
import { CODE_SEND_SLOW, CODE_SEND_TIMEOUT_MS, RESEND_READY, codeSendView, resendButtonFace, resendCodeLabel, resendReadyAnnouncement } from "@/data/fieldCheck";
import { EMAIL_INSET } from "@/components/emailLink";
import { TEAM_SIGN_IN_INTRO, emailLooksValid, teamSignInStage } from "@/data/teamSignIn";
import { useTeamAuth } from "@/state/TeamAuth";
import { theme } from "@/theme/theme";

/** Space kept between Sign in and the keyboard. */
const SIGN_IN_MARGIN = 8;

export default function TeamSignInScreen() {
  const team = useTeamAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [countdownFrom, setCountdownFrom] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<"slow" | "sent" | null>(null);
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const codeY = useRef<number | null>(null);
  const viewport = useRef<{ height: number; contentTop: number } | null>(null);
  const signInBox = useRef<{ y: number; height: number } | null>(null);
  const keyboardUp = useRef(false);
  const resendWasEnabled = useRef(false);
  const resend = notice === "sent" && countdownFrom != null ? resendCodeLabel(countdownFrom, now) : { enabled: false, label: busy ? "Sending…" : "Send a new code" };
  const resendFace = resendButtonFace(resend.enabled);
  const stage = teamSignInStage(sentAt != null);

  useEffect(() => {
    if (countdownFrom == null) {
      resendWasEnabled.current = false;
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [countdownFrom]);

  useEffect(() => {
    const announcement = resendReadyAnnouncement(resendWasEnabled.current, resend.enabled);
    resendWasEnabled.current = resend.enabled;
    if (announcement) AccessibilityInfo.announceForAccessibility(RESEND_READY);
  }, [resend.enabled]);

  useEffect(() => {
    if (!stage.codeField) return;
    const timer = setTimeout(() => codeRef.current?.focus(), 50);
    return () => clearTimeout(timer);
  }, [stage.codeField]);

  // Scroll the code block (label, field, error, Sign in) to just below the
  // sticky Back bar. Scrolling to the end pushed the field under the bar at
  // 2x (VC48-01). The screen's top padding already clears the bar.
  // If label, field, error and Sign in don't all fit above the keyboard,
  // scroll further so Sign in is fully visible (VC49-07).
  function scrollToCode() {
    const y = codeY.current;
    if (y == null) return;
    let target = y;
    const view = viewport.current;
    const button = signInBox.current;
    if (view && button) {
      const bottom = y + button.y + button.height;
      target = Math.max(y, bottom + view.contentTop - view.height + SIGN_IN_MARGIN);
    }
    scrollRef.current?.scrollTo({ y: Math.max(0, Math.round(target)), animated: true });
  }

  // At large text the keyboard opens after the field is focused and the
  // screen shrinks. Scroll again once it is up so Sign in stays above it (VC47-04).
  useEffect(() => {
    if (!stage.codeField) return;
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      keyboardUp.current = true;
      scrollToCode();
      // The screen finishes shrinking a moment later; measure again.
      setTimeout(scrollToCode, 60);
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardUp.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [stage.codeField]);

  // An error box pushes Sign in down while the keyboard is up.
  useEffect(() => {
    if (!stage.codeField || !keyboardUp.current) return;
    const timer = setTimeout(scrollToCode, 60);
    return () => clearTimeout(timer);
  }, [error, stage.codeField]);

  function submitCode() {
    if (busy || code.replace(/\D/g, "").length !== 6) return;
    void verify();
  }

  function submitEmail() {
    if (!emailLooksValid(email) || busy) return;
    void send();
  }

  async function send() {
    const started = Date.now();
    const waiting = codeSendView({ elapsedMs: 0, settled: undefined });
    setBusy(waiting.busy);
    setError(null);
    setNotice(null);
    setCountdownFrom(null);
    const timer = setTimeout(() => {
      const slow = codeSendView({ elapsedMs: CODE_SEND_TIMEOUT_MS, settled: undefined });
      setBusy(slow.busy);
      setNotice((current) => (current === "sent" ? current : slow.notice));
      setSentAt((current) => current ?? Date.now());
    }, CODE_SEND_TIMEOUT_MS);
    const message = await team.sendCode(email);
    clearTimeout(timer);
    const settled = codeSendView({ elapsedMs: Date.now() - started, settled: message });
    setBusy(settled.busy);
    setError(settled.error);
    setNotice(settled.notice);
    if (settled.codeStep) setSentAt((current) => current ?? Date.now());
    if (settled.notice === "sent") setCountdownFrom(Date.now());
  }

  async function verify() {
    setBusy(true);
    setError(null);
    const message = await team.verifyCode(email, code, sentAt);
    setBusy(false);
    if (message) {
      setError(message);
      setCode("");
      codeRef.current?.focus();
    } else router.back();
  }

  return (
    <Screen
      avoidKeyboard
      scrollRef={scrollRef}
      header={<BackBar label="Back" />}
      landmark="Team sign-in"
      onViewport={(height, contentTop) => {
        viewport.current = { height, contentTop };
      }}
    >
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
      {notice === "sent" ? (
        <View style={styles.sent}>
          <AppText>✓ Code sent. Check your email.</AppText>
        </View>
      ) : null}
      {notice === "slow" && !error ? <AppText>{CODE_SEND_SLOW}</AppText> : null}
      {stage.codeField ? (
        <View
          testID="code-block"
          style={styles.codeBlock}
          onLayout={(event) => {
            codeY.current = event.nativeEvent.layout.y;
          }}
        >
          <AppText kind="title3">6-digit code</AppText>
          <TextInput
            ref={codeRef}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
            autoFocus
            onFocus={() => scrollToCode()}
            returnKeyType="done"
            onSubmitEditing={() => submitCode()}
            accessibilityLabel="6-digit code"
            maxLength={6}
            style={[styles.field, error ? styles.fieldError : null]}
          />
          {error ? (
            <View accessibilityRole="alert" style={styles.error}>
              <AppText>⚠ {error}</AppText>
            </View>
          ) : null}
          {stage.signIn ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign in"
              disabled={busy}
              onPress={() => void verify()}
              onLayout={(event) => {
                signInBox.current = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height };
              }}
              style={styles.signIn}
            >
              <AppText style={styles.actionLabel} color={theme.colors.onColor}>Sign in</AppText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {!stage.codeField && error ? (
        <View accessibilityRole="alert" style={styles.error}>
          <AppText>⚠ {error}</AppText>
        </View>
      ) : null}
      {stage.sendCode ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Send code" disabled={!emailLooksValid(email) || busy} onPress={() => submitEmail()} style={styles.send}>
          <AppText kind="button" color={theme.colors.onColor}>{busy ? "Sending…" : "Send code"}</AppText>
        </Pressable>
      ) : null}
      {stage.resend ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send a new code"
          disabled={!resend.enabled || busy}
          onPress={() => {
            if (!resend.enabled) return;
            void send();
          }}
          style={[styles.secondary, resendButtonFace(resend.enabled)]}
        >
          <AppText style={styles.actionLabel} color={resendFace.color}>{resend.label}</AppText>
        </Pressable>
      ) : null}
      <View style={{ height: theme.size.tabBar + theme.space.xl }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  codeBlock: { gap: theme.space.lg },
  field: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    paddingLeft: EMAIL_INSET,
    paddingRight: EMAIL_INSET,
    fontSize: theme.fontSize.bodyLarge,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
  },
  sent: {
    backgroundColor: "#E3EDE5",
    borderRadius: theme.radius.md,
    padding: theme.space.md,
  },
  fieldError: { borderColor: theme.colors.terracotta },
  actionLabel: {
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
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
    alignItems: "center",
    justifyContent: "center",
  },
  secondary: {
    minHeight: 56,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
  },
  busy: { opacity: 0.6 },
});
