export const TEAM_SIGN_IN_INTRO = "For the team that checks plant spots. You don't need this to use the app.";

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
