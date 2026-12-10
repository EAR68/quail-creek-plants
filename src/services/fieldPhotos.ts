import { PHOTO_JPEG_QUALITY, PHOTO_JPEG_RETRY_QUALITY, PHOTO_BYTE_LIMIT, fittedPhotoSize } from "@/data/addPlantHere";

export const PHOTO_UPLOAD_TIMEOUT_MS = 45_000;

export type ManipulatorSave = { compress: number; format: "jpeg" };
export type ManipulatorAction = { resize: { width: number; height: number } };
export type ManipulatedPhoto = { uri: string; width: number; height: number };

export type PhotoManipulator = (
  uri: string,
  actions: readonly ManipulatorAction[],
  save: ManipulatorSave,
) => Promise<ManipulatedPhoto>;

/**
 * Resize to a 1200 px long edge and re-encode as JPEG. The new file is the
 * only bytes we keep: rotation is baked in, and EXIF (including GPS) is gone.
 */
export async function processFieldPhoto(input: {
  uri: string;
  width: number;
  height: number;
  manipulate: PhotoManipulator;
  byteSize: (uri: string) => Promise<number>;
}): Promise<{ uri: string; width: number; height: number; exif: null }> {
  const size = fittedPhotoSize(input.width, input.height);
  const actions: ManipulatorAction[] = [{ resize: size }];
  const first = await input.manipulate(input.uri, actions, { compress: PHOTO_JPEG_QUALITY, format: "jpeg" });
  const bytes = await input.byteSize(first.uri);
  if (bytes <= PHOTO_BYTE_LIMIT) return { uri: first.uri, width: first.width, height: first.height, exif: null };
  const second = await input.manipulate(first.uri, actions, { compress: PHOTO_JPEG_RETRY_QUALITY, format: "jpeg" });
  return { uri: second.uri, width: second.width, height: second.height, exif: null };
}

export type StorageFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Staging Storage answers HTTP 400 with the real code in the JSON body
 * (`statusCode` "409" or "404"). A real HTTP 409/404 is the same outcome.
 */
export function storageStatusCode(httpStatus: number, body: unknown): number {
  const record = body && typeof body === "object" ? (body as { statusCode?: unknown }) : null;
  const raw = record?.statusCode;
  const parsed = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  if (parsed === 409 || parsed === 404 || parsed === 403) return parsed;
  return httpStatus;
}

function storageFailure(code: number): { ok: false; code: string } {
  if (code === 401 || code === 403) return { ok: false, code: "session_expired" };
  if (code >= 500 || code === 408 || code === 429) return { ok: false, code: "server_error" };
  return { ok: false, code: "save_failed" };
}

/** Upload one JPEG. A 409 means the object is already there, which is success. */
export async function uploadFieldPhoto(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  path: string;
  bytes: Uint8Array | Blob;
  fetcher?: StorageFetch;
  timeoutMs?: number;
}): Promise<{ ok: true; already: boolean } | { ok: false; code: string }> {
  const fetcher = input.fetcher ?? fetch;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timeoutMs = input.timeoutMs ?? PHOTO_UPLOAD_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => {
      controller?.abort();
      resolve("timeout");
    }, timeoutMs);
  });
  const attempt = (async (): Promise<{ ok: true; already: boolean } | { ok: false; code: string } | "network"> => {
    try {
      const body = input.bytes instanceof Uint8Array ? input.bytes : input.bytes;
      const response = await fetcher(`${input.origin}/storage/v1/object/plant-photos/${input.path}`, {
        method: "POST",
        headers: {
          apikey: input.anonKey,
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": "image/jpeg",
          "x-upsert": "false",
        },
        body: body as BodyInit,
        signal: controller?.signal,
      });
      if (response.ok) return { ok: true, already: false };
      const payload: unknown = await response.json().catch(() => null);
      const code = storageStatusCode(response.status, payload);
      if (code === 409) return { ok: true, already: true };
      return storageFailure(code);
    } catch {
      return "network";
    }
  })();
  const result = await Promise.race([attempt, timedOut]);
  if (timer) clearTimeout(timer);
  if (result === "timeout") return { ok: false, code: "timeout" };
  if (result === "network") return { ok: false, code: "could_not_save" };
  return result;
}

export async function deleteFieldPhoto(input: {
  origin: string;
  anonKey: string;
  accessToken: string;
  path: string;
  fetcher?: StorageFetch;
}): Promise<{ ok: true } | { ok: false; code: string }> {
  const fetcher = input.fetcher ?? fetch;
  try {
    const response = await fetcher(`${input.origin}/storage/v1/object/plant-photos/${input.path}`, {
      method: "DELETE",
      headers: {
        apikey: input.anonKey,
        Authorization: `Bearer ${input.accessToken}`,
      },
    });
    if (response.ok) return { ok: true };
    const payload: unknown = await response.json().catch(() => null);
    const code = storageStatusCode(response.status, payload);
    if (code === 404) return { ok: true };
    return storageFailure(code);
  } catch {
    return { ok: false, code: "could_not_save" };
  }
}

/** Paths the removal RPC listed, as "plant/file.jpg". */
export function filesFromRemoval(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const files = (data as { files?: unknown }).files;
  if (!Array.isArray(files)) return [];
  return files.filter((file): file is string => typeof file === "string" && file.includes("/"));
}
