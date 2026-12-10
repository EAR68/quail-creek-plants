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
  "possible_duplicate",
  "plant_not_found",
  "bad_location_id",
  "too_far_from_community",
  "photo_not_uploaded",
  "too_many_photos",
  "not_added_in_field",
] as const;

/** A save that has not answered by now is abandoned (VC48-02). */
export const ADMIN_SAVE_TIMEOUT_MS = 15_000;

export function adminErrorCode(message: string): string {
  const found = [...CODES].sort((left, right) => right.length - left.length).find((code) => message.includes(code));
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
  if (code === "too_far_from_community") return "Too far from Quail Creek. This spot is more than 5 km from the clubhouse. Move the pin closer, or use your current location.";
  if (code === "possible_duplicate") return "This plant already has a spot nearby.";
  if (code === "plant_not_found") return "That plant isn't in the catalog.";
  if (code === "not_added_in_field") return "Only a spot added with Add plant here can be removed here.";
  if (code === "photo_not_uploaded" || code === "too_many_photos") return "Couldn't save the photo. Please try again.";
  if (code === "could_not_save" || code === "timeout") return "Couldn't save. Check your connection.";
  if (code === "session_expired") return "Your team sign-in expired. Sign in again.";
  return "Couldn't save. Please try again.";
}

/**
 * admin_add_location answers a nearby pin with HTTP 200 and ok:false, so the
 * nearby spot id is not lost in an exception.
 */
export function softAdminCode(data: unknown): { code: string; nearLocationId: string | null; meters: number | null } | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (record.ok !== false || typeof record.code !== "string") return null;
  const near = record.near_location_id;
  const meters = record.meters;
  return {
    code: record.code,
    nearLocationId: typeof near === "string" ? near : null,
    meters: typeof meters === "number" ? meters : null,
  };
}

/** The same errors, worded for an undo. */
export function undoErrorCopy(code: string): string {
  if (code === "could_not_save" || code === "timeout" || code === "server_error") return "Couldn't undo. Check your connection.";
  if (code === "nothing_to_undo") return "There's nothing to undo for this spot.";
  if (code === "spot_changed") return "Someone else moved this spot. Nothing was undone.";
  if (code === "not_admin" || code === "session_expired") return adminErrorCopy(code);
  return "Couldn't undo. Please try again.";
}

/**
 * The first try gets this long. A request on a dead pooled connection (a TCP stall
 * that cleared on the same interface) never answers, so it is cut off here and
 * tried once more on a fresh connection within the 15 s budget (VC54-07).
 */
export const ADMIN_ATTEMPT_TIMEOUT_MS = 7_000;
/** A retry needs at least this much of the budget left to be worth sending. */
const ADMIN_RETRY_MIN_MS = 2_000;

/** Drops React Native's pooled HTTP connections (native QcNetwork), so the next request opens a new one. */
export function evictHttpConnections(): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { requireOptionalNativeModule } = require("expo-modules-core") as {
      requireOptionalNativeModule: <T>(name: string) => T | null;
    };
    requireOptionalNativeModule<{ evictConnections: () => number }>("QcNetwork")?.evictConnections();
  } catch {
    // No native module (web, tests): nothing pooled to drop.
  }
}

type Attempt = AdminRpcResult | "network" | "timeout";

async function attemptAdminRpc(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  name: string;
  body: string;
  fetcher: typeof fetch;
  timeoutMs: number;
}): Promise<Attempt> {
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve("timeout");
    }, Math.max(0, input.timeoutMs));
  });
  const attempt = (async (): Promise<Attempt> => {
    let response: Response;
    try {
      response = await input.fetcher(`${input.origin}/rest/v1/rpc/${input.name}`, {
        method: "POST",
        headers: {
          apikey: input.anonKey,
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: input.body,
        signal: controller?.signal,
      });
    } catch {
      return "network";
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
  return result;
}

/**
 * One admin RPC within its budget (15 s by default). A request that never got an
 * answer (fetch threw, or the first try's 7 s ran out) is retried once on a fresh
 * connection. Every write carries its request_id and the server replays a repeat,
 * so a retry can't apply twice. A server answer is final (VC54-07).
 */
export async function callAdminRpc(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  name: string;
  body: Record<string, unknown>;
  fetcher?: typeof fetch;
  timeoutMs?: number;
  /** Drops pooled connections before the retry; the native pool by default. */
  evict?: () => void;
}): Promise<AdminRpcResult> {
  const fetcher = input.fetcher ?? fetch;
  const budget = input.timeoutMs ?? ADMIN_SAVE_TIMEOUT_MS;
  const started = Date.now();
  const body = JSON.stringify(input.body);
  const common = { origin: input.origin, anonKey: input.anonKey, accessToken: input.accessToken, name: input.name, body, fetcher };
  const first = await attemptAdminRpc({ ...common, timeoutMs: Math.min(budget, ADMIN_ATTEMPT_TIMEOUT_MS) });
  if (first !== "network" && first !== "timeout") return first;
  const left = budget - (Date.now() - started);
  if (left < ADMIN_RETRY_MIN_MS) return { ok: false, code: first === "timeout" ? "timeout" : "could_not_save" };
  (input.evict ?? evictHttpConnections)();
  const second = await attemptAdminRpc({ ...common, timeoutMs: left });
  if (second === "network") return { ok: false, code: "could_not_save" };
  if (second === "timeout") return { ok: false, code: "timeout" };
  return second;
}
