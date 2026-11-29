import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/data/contrast";
import { CODE_EXPIRED, CODE_REJECTED, resendCodeLabel } from "@/data/fieldCheck";
import { TEAM_SIGN_IN_INTRO, emailLooksValid, teamSignInStage } from "@/data/teamSignIn";
import { colors } from "@/theme/theme";

describe("team sign-in copy and steps", () => {
  it("uses the team intro and does not say volunteers", () => {
    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    const copy = readFileSync("src/data/teamSignIn.ts", "utf8");
    expect(TEAM_SIGN_IN_INTRO).toBe("For the team that checks plant spots. You don't need this to use the app.");
    expect(screen).toContain("{TEAM_SIGN_IN_INTRO}");
    expect(screen.toLowerCase()).not.toContain("volunteer");
    expect(copy.toLowerCase()).not.toContain("volunteer");
  });

  it("shows the code field only after a code is sent", () => {
    expect(teamSignInStage(false)).toEqual({
      email: true,
      sendCode: true,
      sentLine: false,
      codeField: false,
      signIn: false,
      resend: false,
    });
    expect(teamSignInStage(true)).toEqual({
      email: true,
      sendCode: false,
      sentLine: true,
      codeField: true,
      signIn: true,
      resend: true,
    });
    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(screen).toContain("stage.codeField");
    expect(screen).toContain('textContentType="oneTimeCode"');
    expect(screen).toContain('autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}');
    expect(screen).toContain("autoFocus");
    expect(screen).toContain("minHeight: 56");
    expect(screen).toContain("minHeight: 60");
    expect(resendCodeLabel(1_000, 1_000).label).toBe("Send a new code in 0:30");
    expect(CODE_REJECTED).toBe("That code didn't work. Check the email and try again.");
    expect(CODE_EXPIRED).toBe("Code expired. Send a new one.");
    const auth = readFileSync("src/state/TeamAuth.tsx", "utf8");
    expect(auth).toContain("verifyErrorCopy");
    expect(auth).toContain("CODE_REJECTED");
  });
});

describe("team sign-in email field", () => {
  it("uses the email keyboard and only sends a valid address", () => {
    expect(emailLooksValid("quailcreekwonder@gmail.com")).toBe(true);
    expect(emailLooksValid("  quailcreekwonder@gmail.com  ")).toBe(true);
    expect(emailLooksValid("")).toBe(false);
    expect(emailLooksValid("not-an-email")).toBe(false);
    expect(emailLooksValid("missing-dot@gmail")).toBe(false);
    expect(emailLooksValid("quailcreekwonder@gmail.com\u200b")).toBe(false);

    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(screen).toContain('keyboardType="email-address"');
    expect(screen).toContain('autoCapitalize="none"');
    expect(screen).toContain('autoComplete="email"');
    expect(screen).toContain("returnKeyType=\"send\"");
    expect(screen).toContain("onSubmitEditing={() => submitEmail()}");
    expect(screen).toContain("disabled={!emailLooksValid(email) || busy}");
    expect(screen).toContain('{busy ? "Sending…" : "Send code"}');
    expect(screen.includes("ActivityIndicator")).toBe(false);
  });

  it("centers Sign in and the resend button, and marks a wrong code", () => {
    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(screen).toMatch(/signIn:\s*\{[^}]*alignItems:\s*"center"/);
    expect(screen).toMatch(/signIn:\s*\{[^}]*justifyContent:\s*"center"/);
    expect(screen).toContain("fontSize: 18");
    expect(screen).toContain('fontWeight: "700"');
    expect(screen).toContain("resendButtonFace(resend.enabled)");
    expect(screen).toContain("announceForAccessibility(RESEND_READY)");
    expect(screen).toContain("✓ Code sent. Check your email.");
    expect(screen).toContain("#E3EDE5");
    expect(screen).toContain("⚠");
    expect(screen).toContain('setCode("")');
    expect(screen).toContain("codeRef.current?.focus()");
  });
});

describe("team sign-in row", () => {
  it("makes the whole Team sign-in row a button at least 48dp tall", () => {
    const about = readFileSync("src/app/about.tsx", "utf8");
    const labelAt = about.indexOf(">Team sign-in<");
    expect(labelAt).toBeGreaterThan(-1);
    const opener = about.lastIndexOf("<Pressable", labelAt);
    const closer = about.indexOf("</Pressable>", labelAt);
    const row = about.slice(opener, closer);
    expect(row).toContain('accessibilityRole="button"');
    expect(row).toContain('accessibilityLabel="Team sign-in"');
    expect(row).toContain("Team sign-in");
    expect(about).toMatch(/teamRow:\s*\{[^}]*minHeight:\s*48/);
  });

  it("keeps the Team sign-in label at least 4.5:1 on sand", () => {
    expect(colors.sand).toBe("#F7EFE2");
    const about = readFileSync("src/app/about.tsx", "utf8");
    const labelAt = about.indexOf(">Team sign-in<");
    const label = about.slice(Math.max(0, labelAt - 120), labelAt);
    expect(label).toContain("teamSignInLabel");
    expect(contrastRatio(colors.teamSignInLabel, colors.sand)).toBeGreaterThanOrEqual(4.5);
  });
});
