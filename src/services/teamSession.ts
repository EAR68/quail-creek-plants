/** Supabase sessions can exceed the old 2048-byte SecureStore limit, so they are stored in pieces. */
export const SESSION_CHUNK = 1800;

export function sessionChunks(value: string, size = SESSION_CHUNK): string[] {
  if (value.length === 0) return [""];
  const parts: string[] = [];
  for (let index = 0; index < value.length; index += size) parts.push(value.slice(index, index + size));
  return parts;
}

export function joinSessionChunks(parts: readonly string[]): string {
  return parts.join("");
}

export function otpSignInParams(email: string): { email: string; options: { shouldCreateUser: false } } {
  return { email: email.trim(), options: { shouldCreateUser: false } };
}

export function otpVerifyParams(email: string, token: string): { email: string; token: string; type: "email" } {
  return { email: email.trim(), token: token.replace(/\D/g, "").slice(0, 6), type: "email" };
}
