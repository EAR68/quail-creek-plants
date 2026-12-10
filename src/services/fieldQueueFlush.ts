import AsyncStorage from "@react-native-async-storage/async-storage";

import { callAdminRpc, softAdminCode } from "@/services/adminRpc";
import { deleteFieldPhoto, uploadFieldPhoto } from "@/services/fieldPhotos";
import { FIELD_QUEUE_KEY, pendingFieldEdits, type FieldQueueItem } from "@/services/fieldQueue";
import { readCatalogEnv } from "@/services/remoteCatalog";
import { readSpotBases, recordBase, writeSpotBases } from "@/services/spotBases";

export type FieldSendResult = { ok: true; data?: unknown } | { ok: false; code: string; data?: unknown };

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
  if (timeoutMs !== undefined && timeoutMs <= 0) return { ok: false, code: "timeout" };
  if (item.kind === "delete_files") {
    for (const path of item.files ?? []) {
      const removed = await deleteFieldPhoto({ origin: env.supabaseUrl, anonKey: env.anonKey, accessToken: token, path });
      if (!removed.ok) return removed;
    }
    return { ok: true };
  }
  if (item.kind === "add_photo") {
    const plantId = item.plantId ?? "";
    const photoId = item.photoId ?? "";
    const path = `${plantId}/field_${photoId}.jpg`;
    const bytes = item.localPath ? await readLocalPhoto(item.localPath) : null;
    if (!bytes) return { ok: false, code: "could_not_save" };
    const uploaded = await uploadFieldPhoto({ origin: env.supabaseUrl, anonKey: env.anonKey, accessToken: token, path, bytes });
    if (!uploaded.ok) return uploaded;
    const registered = await callAdminRpc({
      origin: env.supabaseUrl,
      anonKey: env.anonKey,
      accessToken: token,
      name: "admin_add_location_photo",
      body: rpcBody(item, allowFar),
      timeoutMs,
    });
    if (!registered.ok) {
      // The file is already public. A refused row must not leave it behind.
      // A dropped connection may have inserted the row, so that file stays for the retry.
      if (registered.code !== "could_not_save" && registered.code !== "timeout" && registered.code !== "server_error" && registered.code !== "revision_missing") {
        await deleteFieldPhoto({ origin: env.supabaseUrl, anonKey: env.anonKey, accessToken: token, path });
      }
      return { ok: false, code: registered.code };
    }
    const softPhoto = softAdminCode(registered.data);
    if (softPhoto) return { ok: false, code: softPhoto.code, data: registered.data };
    return { ok: true, data: registered.data };
  }
  const name = rpcName(item.kind);
  const body = rpcBody(item, allowFar);
  const result = await callAdminRpc({ origin: env.supabaseUrl, anonKey: env.anonKey, accessToken: token, name, body, timeoutMs });
  if (!result.ok) return { ok: false, code: result.code };
  const soft = softAdminCode(result.data);
  if (soft) return { ok: false, code: soft.code, data: result.data };
  return { ok: true, data: result.data };
}

function rpcName(kind: FieldQueueItem["kind"]): string {
  if (kind === "confirm") return "admin_confirm_spot";
  if (kind === "undo") return "admin_undo_spot";
  if (kind === "add_location") return "admin_add_location";
  if (kind === "add_photo") return "admin_add_location_photo";
  if (kind === "remove_added") return "admin_remove_added_location";
  return "admin_move_spot";
}

function rpcBody(item: FieldQueueItem, allowFar: boolean): Record<string, unknown> {
  if (item.kind === "undo") return { location_id: item.spotId, request_id: item.requestId, undo_of: item.undoOf };
  if (item.kind === "confirm") return { location_id: item.spotId, base_lat: item.baseLat, base_lon: item.baseLon, request_id: item.requestId };
  if (item.kind === "add_location") {
    return {
      request_id: item.requestId,
      location_id: item.spotId,
      plant_id: item.plantId,
      lat: item.lat,
      lon: item.lon,
      accuracy_m: item.accuracyM ?? null,
      source: item.source,
      allow_nearby: item.allowNearby === true,
      private_yard: item.privateYard === true,
      owner_ok: item.ownerOk === true,
    };
  }
  if (item.kind === "add_photo") {
    return {
      request_id: item.requestId,
      location_id: item.locationId ?? item.spotId.split("#")[0],
      photo_id: item.photoId,
      file: `field_${item.photoId}.jpg`,
      caption: item.caption ?? "",
    };
  }
  if (item.kind === "remove_added") return { request_id: item.requestId, location_id: item.spotId };
  return {
    location_id: item.spotId,
    lat: item.lat,
    lon: item.lon,
    base_lat: item.baseLat,
    base_lon: item.baseLon,
    request_id: item.requestId,
    source: item.source,
    allow_far: allowFar,
  };
}

async function readLocalPhoto(path: string): Promise<Uint8Array | null> {
  const { readStoredPhoto } = await import("@/services/fieldPhotoCapture");
  return readStoredPhoto(path);
}

export type FlushOutcome = {
  sent: string[];
  rejected: { requestId: string; code: string; nearLocationId?: string | null }[];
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
  const failedAdds = new Set<string>();
  for (const item of input.items) {
    if (item.kind === "add_photo") {
      const locationId = item.locationId ?? item.spotId.split("#")[0] ?? "";
      if (failedAdds.has(locationId)) {
        outcome.rejected.push({ requestId: item.requestId, code: "dropped_with_location" });
        continue;
      }
    }
    let result = await input.send(item, token);
    if (!result.ok && result.code === "request_mismatch") {
      token = (await input.refresh()) || token;
      result = await input.send(item, token);
    } else if (!result.ok && result.code === "session_expired") {
      const next = await input.refresh();
      if (next && next !== token) {
        token = next;
        result = await input.send(item, token);
      }
    }
    if (result.ok) {
      outcome.sent.push(item.requestId);
      if (result.data != null) outcome.answers = { ...outcome.answers, [item.requestId]: { spotId: item.spotId, data: result.data } };
      continue;
    }
    if (saveFailureKind(result.code) === "permanent") {
      const soft = softAdminCode(result.data);
      outcome.rejected.push({
        requestId: item.requestId,
        code: result.code,
        ...(soft?.nearLocationId ? { nearLocationId: soft.nearLocationId } : {}),
      });
      if (item.kind === "add_location" && result.code !== "possible_duplicate") failedAdds.add(item.spotId);
      continue;
    }
    outcome.stopped = result.code;
    break;
  }
  return outcome;
}

export function applyFlush(queue: readonly FieldQueueItem[], outcome: FlushOutcome): FieldQueueItem[] {
  const rejected = new Map(outcome.rejected.map((entry) => [entry.requestId, entry]));
  const failedLocations = new Set(
    queue
      .filter((item) => item.kind === "add_location" && rejected.get(item.requestId)?.code !== "possible_duplicate" && rejected.has(item.requestId))
      .map((item) => item.spotId),
  );
  return queue
    .filter((entry) => !outcome.sent.includes(entry.requestId))
    .filter((entry) => {
      if (entry.kind !== "add_photo") return true;
      const locationId = entry.locationId ?? entry.spotId.split("#")[0] ?? "";
      return !failedLocations.has(locationId);
    })
    .map((entry) => {
      const failure = rejected.get(entry.requestId);
      if (!failure) return entry;
      return {
        ...entry,
        status: "failed" as const,
        failureCode: failure.code,
        ...(failure.nearLocationId ? { nearLocationId: failure.nearLocationId } : {}),
      };
    });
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
    const pending = pendingFieldEdits(await readQueue(), input.userId);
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
