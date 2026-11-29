export type AdminRpcResult =
  | { ok: true; data: Record<string, unknown> }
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

export function adminErrorCode(message: string): string {
  const found = CODES.find((code) => message.includes(code));
  return found ?? "save_failed";
}

export function adminErrorCopy(code: string): string {
  if (code === "not_admin") return "You're not signed in as team. Sign in again.";
  if (code === "spot_changed") return "Someone else moved this spot. Your edit was not saved.";
  if (code === "same_plant_overlap") return "That spot already has this plant.";
  if (code === "too_far") return "This move is farther than usual. Save it only if you mean to.";
  if (code === "could_not_save") return "Couldn't save. Check your connection.";
  return "Couldn't save. Please try again.";
}

export async function callAdminRpc(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  name: string;
  body: Record<string, unknown>;
  fetcher?: typeof fetch;
}): Promise<AdminRpcResult> {
  const fetcher = input.fetcher ?? fetch;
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
    });
  } catch {
    return { ok: false, code: "could_not_save" };
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload === "object" && "message" in payload ? String(payload.message) : "";
    return { ok: false, code: adminErrorCode(message) };
  }
  const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  return { ok: true, data };
}
