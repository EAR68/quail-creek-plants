export const TEAM_SIGN_IN_INTRO = "For the team that checks plant spots. You don't need this to use the app.";

/** An address with a name, an @, and a dot in the domain. Display breaks are not part of it. */
export function emailLooksValid(value: string): boolean {
  const email = value.trim();
  if (email.includes("\u200b")) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function teamSignInStage(codeSent: boolean): {
  email: boolean;
  sendCode: boolean;
  sentLine: boolean;
  codeField: boolean;
  signIn: boolean;
  resend: boolean;
} {
  return {
    email: true,
    sendCode: !codeSent,
    sentLine: codeSent,
    codeField: codeSent,
    signIn: codeSent,
    resend: codeSent,
  };
}
