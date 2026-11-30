import AsyncStorage from "@react-native-async-storage/async-storage";

import { callAdminRpc } from "@/services/adminRpc";
import { FIELD_QUEUE_KEY, type FieldQueueItem } from "@/services/fieldQueue";
import { readCatalogEnv } from "@/services/remoteCatalog";
import { readSpotBases, recordBase, writeSpotBases } from "@/services/spotBases";

export type FieldSendResult = { ok: true; data?: unknown } | { ok: false; code: string };

/**
 * Codes that stop the flush: the connection, the session, or the server
 * itself. The edit stays pending and later edits wait, still in order.
 * not_admin means the session lost team rights (sign in again).
 * revision_missing is a broken server catalog row, not this edit.
 */
const STOP = new Set(["could_not_save", "timeout", "session_expired", "server_error", "not_admin", "revision_missing"]);

/**
 * Everything else is permanent for this edit, including every other code the
 * server functions raise (see adminServerCodes.test.ts) and unknown 4xx
 * answers (save_failed): the edit is marked failed and the flush goes on.
 * spot_changed is the staleness guard: the server compared base_lat/base_lon
 * and wrote nothing.
 */
export function saveFailureKind(code: string): "permanent" | "stop" {
  return STOP.has(code) ? "stop" : "permanent";
}

/** An app closed mid-send leaves "saving". Those edits are sent again. */
export function requeueStaleSaving(queue: readonly FieldQueueItem[]): FieldQueueItem[] {
  return queue.map((item) => (item.status === "saving" ? { ...item, status: "pending" as const } : item));
}

let openCount = 0;
let busy = false;

/** Field check owns the queue while it is open. The app-level flush waits. */
export function setFieldCheckOpen(open: boolean): void {
  openCount = open ? openCount + 1 : Math.max(0, openCount - 1);
  if (!open && openCount === 0) openCount = 0;
}

export function fieldCheckIsOpen(): boolean {
  return openCount > 0;
}

/** One flush at a time across the app. */
export async function withFlushLock<T>(run: () => Promise<T>): Promise<T | null> {
  if (busy) return null;
  busy = true;
  try {
    return await run();
  } finally {
    busy = false;
  }
}

export async function sendFieldEdit(item: FieldQueueItem, allowFar: boolean, token: string, timeoutMs?: number): Promise<FieldSendResult> {
  const env = readCatalogEnv({
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  });
  if (!env.supabaseUrl || !env.anonKey || !token) return { ok: false, code: "could_not_save" };
  const name = item.kind === "confirm" ? "admin_confirm_spot" : item.kind === "undo" ? "admin_undo_spot" : "admin_move_spot";
  const body = item.kind === "undo"
    ? { location_id: item.spotId, request_id: item.requestId, undo_of: item.undoOf }
    : item.kind === "confirm"
      ? { location_id: item.spotId, base_lat: item.baseLat, base_lon: item.baseLon, request_id: item.requestId }
      : {
          location_id: item.spotId,
          lat: item.lat,
          lon: item.lon,
          base_lat: item.baseLat,
          base_lon: item.baseLon,
          request_id: item.requestId,
          source: item.source,
          allow_far: allowFar,
        };
  if (timeoutMs !== undefined && timeoutMs <= 0) return { ok: false, code: "timeout" };
  const result = await callAdminRpc({ origin: env.supabaseUrl, anonKey: env.anonKey, accessToken: token, name, body, timeoutMs });
  return result.ok ? { ok: true, data: result.data } : { ok: false, code: result.code };
}

export type FlushOutcome = {
  sent: string[];
  rejected: { requestId: string; code: string }[];
  /** Code of the connection or session failure that stopped the flush. Later edits wait, still in order. */
  stopped: string | null;
  /** The server's answers for sent edits, by request id (new lat/lon/revision). Present only when there are any. */
  answers?: Record<string, { spotId: string; data: unknown }>;
};

/** Sends edits one at a time in queue order, with one token refresh on request_mismatch. */
export async function flushPending(input: {
  items: readonly FieldQueueItem[];
  token: string;
  refresh: () => Promise<string | null>;
  send: (item: FieldQueueItem, token: string) => Promise<FieldSendResult>;
}): Promise<FlushOutcome> {
  let token = input.token;
  const outcome: FlushOutcome = { sent: [], rejected: [], stopped: null };
  for (const item of input.items) {
    let result = await input.send(item, token);
    if (!result.ok && result.code === "request_mismatch") {
      token = (await input.refresh()) || token;
      result = await input.send(item, token);
    }
    if (result.ok) {
      outcome.sent.push(item.requestId);
      if (result.data != null) outcome.answers = { ...outcome.answers, [item.requestId]: { spotId: item.spotId, data: result.data } };
      continue;
    }
    if (saveFailureKind(result.code) === "permanent") {
      outcome.rejected.push({ requestId: item.requestId, code: result.code });
      continue;
    }
    outcome.stopped = result.code;
    break;
  }
  return outcome;
}

export function applyFlush(queue: readonly FieldQueueItem[], outcome: FlushOutcome): FieldQueueItem[] {
  const rejected = new Set(outcome.rejected.map((entry) => entry.requestId));
  return queue
    .filter((entry) => !outcome.sent.includes(entry.requestId))
    .map((entry) => (rejected.has(entry.requestId) ? { ...entry, status: "failed" as const } : entry));
}

async function readQueue(): Promise<FieldQueueItem[]> {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(FIELD_QUEUE_KEY)) ?? "[]") as unknown;
    return Array.isArray(parsed) ? requeueStaleSaving(parsed as FieldQueueItem[]) : [];
  } catch {
    return [];
  }
}

/**
 * Flush on app start and on return to the foreground, outside field check.
 * Only this admin's pending edits are sent. Returns null when nothing ran.
 */
export async function runFieldQueueFlush(input: {
  userId: string;
  accessToken: string | null;
  refresh: () => Promise<string | null>;
  send?: (item: FieldQueueItem, token: string) => Promise<FieldSendResult>;
}): Promise<FlushOutcome | null> {
  if (fieldCheckIsOpen()) return null;
  return withFlushLock(async () => {
    const pending = (await readQueue()).filter((item) => item.userId === input.userId && item.status === "pending");
    if (!pending.length) return null;
    const token = (await input.refresh()) || input.accessToken;
    if (!token || fieldCheckIsOpen()) return null;
    const outcome = await flushPending({
      items: pending,
      token,
      refresh: input.refresh,
      send: input.send ?? ((item, current) => sendFieldEdit(item, item.allowFar, current)),
    });
    const latest = await readQueue();
    await AsyncStorage.setItem(FIELD_QUEUE_KEY, JSON.stringify(applyFlush(latest, outcome)));
    if (outcome.answers) {
      // Field check may open before the catalog catches up: keep the server's new base (VC49-03).
      let bases = await readSpotBases();
      for (const item of pending) {
        const answer = outcome.answers[item.requestId];
        if (!answer) continue;
        const from = bases[item.spotId]?.from ?? { latitude: item.baseLat, longitude: item.baseLon };
        bases = recordBase(bases, item.spotId, answer.data, from);
      }
      await writeSpotBases(bases);
    }
    return outcome;
  });
}
