/** A set-returning RPC (e.g. admin_spot_checks) answers with an array; keep it (VC51-03). */
export type AdminRpcData = Record<string, unknown> | unknown[];

export type AdminRpcResult =
  | { ok: true; data: AdminRpcData }
  | { ok: false; code: string };

const CODES = [
  "not_admin",
  "spot_not_found",
  "not_on_map",
  "no_change",
  "same_plant_overlap",
  "too_far",
  "bad_coordinate",
  "bad_source",
  "nothing_to_undo",
  "spot_changed",
  "request_mismatch",
  "revision_missing",
  "bad_request",
] as const;

/** A save that has not answered by now is abandoned (VC48-02). */
export const ADMIN_SAVE_TIMEOUT_MS = 15_000;

export function adminErrorCode(message: string): string {
  const found = CODES.find((code) => message.includes(code));
  return found ?? "save_failed";
}

/** The server raises its codes as the whole message, e.g. "spot_not_found". */
export function serverCode(message: string): string | null {
  const text = message.trim();
  return CODES.find((code) => text === code) ?? null;
}

export function adminErrorCopy(code: string): string {
  if (code === "not_admin") return "You're not signed in as team. Sign in again.";
  if (code === "spot_changed") return "Someone else moved this spot. Your edit was not saved.";
  if (code === "same_plant_overlap") return "That spot already has this plant.";
  if (code === "too_far") return "This move is farther than usual. Save it only if you mean to.";
  if (code === "could_not_save" || code === "timeout") return "Couldn't save. Check your connection.";
  if (code === "session_expired") return "Your team sign-in expired. Sign in again.";
  return "Couldn't save. Please try again.";
}

/** The same errors, worded for an undo. */
export function undoErrorCopy(code: string): string {
  if (code === "could_not_save" || code === "timeout" || code === "server_error") return "Couldn't undo. Check your connection.";
  if (code === "nothing_to_undo") return "There's nothing to undo for this spot.";
  if (code === "spot_changed") return "Someone else moved this spot. Nothing was undone.";
  if (code === "not_admin" || code === "session_expired") return adminErrorCopy(code);
  return "Couldn't undo. Please try again.";
}

export async function callAdminRpc(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  name: string;
  body: Record<string, unknown>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}): Promise<AdminRpcResult> {
  const fetcher = input.fetcher ?? fetch;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve("timeout");
    }, input.timeoutMs ?? ADMIN_SAVE_TIMEOUT_MS);
  });
  const attempt = (async (): Promise<AdminRpcResult> => {
    let response: Response;
    try {
      response = await fetcher(`${input.origin}/rest/v1/rpc/${input.name}`, {
        method: "POST",
        headers: {
          apikey: input.anonKey,
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(input.body),
        signal: controller?.signal,
      });
    } catch {
      return { ok: false, code: "could_not_save" };
    }
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      const message = "message" in record ? String(record.message) : "";
      const pgCode = "code" in record ? String(record.code) : "";
      // The server's own code wins over the HTTP status: PostgREST answers
      // P0002 (spot_not_found, nothing_to_undo) with HTTP 500 (VC49-02).
      const known = serverCode(message);
      if (known) return { ok: false, code: known };
      if (response.status === 401 || /^PGRST30\d$/.test(pgCode) || /\bJWT\b/i.test(message)) return { ok: false, code: "session_expired" };
      if (response.status >= 500 || response.status === 429 || response.status === 408) return { ok: false, code: "server_error" };
      return { ok: false, code: adminErrorCode(message) };
    }
    const data: AdminRpcData = Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : {};
    return { ok: true, data };
  })();
  const result = await Promise.race([attempt, timedOut]);
  if (timer) clearTimeout(timer);
  if (result === "timeout") return { ok: false, code: "timeout" };
  return result;
}
