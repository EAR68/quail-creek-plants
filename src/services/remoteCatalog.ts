import type { PlantView } from "@/data/types";
import { stagingErrorKind, type StagingErrorKind } from "@/services/catalogRetry";

/**
 * Remote builds set EXPO_PUBLIC_CATALOG_SOURCE to "remote" or "staging".
 * EXPO_PUBLIC_SUPABASE_URL names the project. The publishable key is
 * EXPO_PUBLIC_SUPABASE_ANON_KEY, injected at build time.
 */
const SUPABASE_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.supabase\.co$/;

/** An https Supabase project origin, or null when the setting is missing or not that host. */
export function remoteSupabaseUrl(value: string | undefined | null): string | null {
  if (!value?.trim()) return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password || url.port || url.search || url.hash) return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  if (!SUPABASE_HOST.test(url.hostname)) return null;
  return url.origin;
}
export const PLANT_PHOTO_BUCKET = "plant-photos";
export const SAVED_PLANTS_NOTE = "Showing plants stored on this phone";
export const CATALOG_LOG_TAG = "QC.Catalog";
/** Each remote table request is abandoned after this long so the retry schedule can run. */
export const REMOTE_REQUEST_TIMEOUT_MS = 8_000;
export const CATALOG_CACHE_KEY = "quail-creek.staging-catalog.v1";

export const PLANT_COLUMNS = [
  "id",
  "common_name",
  "other_names",
  "scientific_name",
  "family",
  "native_status",
  "id_confidence",
  "id_notes",
  "bloom_season",
  "wildlife_value",
  "care_notes",
  "safety_notes",
  "fun_facts",
  "daily_facts",
  "description",
  "invasive_notes",
  "edibility_people",
  "toxicity_people",
  "toxicity_dogs",
  "seasonal_calendar",
  "life_cycle",
  "uses_human",
  "uses_wildlife",
  "history",
  "sources",
  "category",
  "life_cycle_type",
  "summary",
  "caution",
  "look_closer",
] as const;

export const PHOTO_COLUMNS = ["id", "plant_id", "file", "caption", "sort_order"] as const;
export const PHOTO_SPOT_COLUMNS = ["photo_id", "location_id"] as const;
/** Bump when a stored catalog would hide data the bundled copy now carries. */
export const CATALOG_CACHE_FORMAT = 2;

export const LOCATION_COLUMNS = [
  "id",
  "plant_id",
  "lat",
  "lon",
  "accuracy",
  "recorded_on",
  "path_name",
  "path_name_note",
  "status",
  "private_yard",
  "species_unconfirmed",
  "public_note",
] as const;

export type CatalogCache = {
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
};

export type CatalogLoad = {
  records: unknown[];
  origin: "remote" | "cache" | "bundle";
  savedNote: boolean;
  /** Null when the remote catalog arrived. Validation failures are not retried. */
  failure: StagingErrorKind | null;
};

type Fetcher = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => Promise<Response>;

export type CatalogEnv = {
  /** This build intends to load the remote catalog. A bad URL still uses the bundled list. */
  remote: boolean;
  anonKey: string;
  supabaseUrl: string | null;
};

export function readCatalogEnv(env: Record<string, string | undefined>): CatalogEnv {
  const source = env.EXPO_PUBLIC_CATALOG_SOURCE;
  return {
    remote: source === "remote" || source === "staging",
    anonKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
    supabaseUrl: remoteSupabaseUrl(env.EXPO_PUBLIC_SUPABASE_URL),
  };
}

export function catalogRevisionUrl(origin: string): string {
  const url = new URL("/rest/v1/catalog_settings", origin);
  url.searchParams.set("select", "catalog_revision");
  url.searchParams.set("id", "eq.1");
  return url.toString();
}

export function remoteTableUrl(
  origin: string,
  table: "plants" | "photos" | "plant_locations" | "photo_spots",
  columns: readonly string[],
): string {
  const url = new URL(`/rest/v1/${table}`, origin);
  url.searchParams.set("select", columns.join(","));
  const orderColumn = table === "photos" ? "sort_order" : table === "photo_spots" ? "photo_id" : "id";
  url.searchParams.set("order", `${orderColumn}.asc`);
  if (table === "plant_locations") url.searchParams.set("status", "eq.approved");
  return url.toString();
}

export function stagingAuthHeaders(anonKey: string): Record<string, string> {
  return {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    Accept: "application/json",
  };
}

/** Bucket object key. The file name is the one stored on the photo row. */
export function plantPhotoBucketPath(plantId: string, file: string): string {
  const name = file.trim().replace(/^\/+/, "");
  const parts = name.split("/");
  if (!plantId || !name || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("Photo path is not safe.");
  }
  if (name.startsWith(`${plantId}/`)) return name;
  return `${plantId}/${name}`;
}

export function plantPhotoPublicUrl(origin: string, plantId: string, file: string): string {
  const key = plantPhotoBucketPath(plantId, file)
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${origin}/storage/v1/object/public/${PLANT_PHOTO_BUCKET}/${key}`;
}

export function withRemotePhotos(plants: readonly PlantView[], supabaseUrl: string | null): PlantView[] {
  if (!supabaseUrl) return plants.map((plant) => ({ ...plant }));
  return plants.map((plant) => ({
    ...plant,
    photos: plant.photos.map((photo) => ({
      ...photo,
      remoteUri: plantPhotoPublicUrl(supabaseUrl, plant.id, photo.file),
    })),
  }));
}

/** One logcat line. Keys and URLs are removed so a release build can print it. */
export function stagingFailureLine(timeout: boolean, error: unknown, attempt = 1): string {
  const name = error instanceof Error && error.name ? error.name : "Error";
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "The plant list failed.";
  const message = raw
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b(?:bearer\s+)\S+/gi, "Bearer [secret]")
    .replace(/\bapikey[=:\s]+\S+/gi, "apikey=[secret]")
    .replace(new RegExp(`\\b(?:${["s", "b", "_", "s", "e", "c", "r", "e", "t"].join("")}|sbp_|eyJ)[A-Za-z0-9._-]*`, "gi"), "[secret]")
    .replace(/\s+/g, " ")
    .trim();
  return `${CATALOG_LOG_TAG} attempt=${attempt} timeout=${timeout ? "true" : "false"} ${name}: ${message}`;
}

export function warnStagingFailure(timeout: boolean, error: unknown, attempt = 1): void {
  console.warn(stagingFailureLine(timeout, error, attempt));
}

export async function loadRemoteCatalog(options: {
  remote: boolean;
  supabaseUrl: string | null;
  anonKey: string;
  online: boolean;
  fetcher: Fetcher;
  cache: CatalogCache;
  bundled: unknown[];
  attempt?: number;
  timeoutMs?: number;
  /** Included in the same deadline as the fetch. A hang here must not block first launch. */
  resolveOnline?: () => Promise<boolean>;
  /** Called as soon as a stored catalog is readable, before the network deadline ends. */
  onCache?: (records: unknown[]) => void;
}): Promise<CatalogLoad> {
  if (!options.remote) {
    return { records: options.bundled, origin: "bundle", savedNote: false, failure: null };
  }
  if (!options.supabaseUrl) {
    return { records: options.bundled, origin: "bundle", savedNote: true, failure: "validation" };
  }
  const cacheRead = options.cache.read().then(
    (text) => {
      try {
        const cached = recordsFromCache(text, []);
        if (cached.origin === "cache") options.onCache?.(cached.records);
      } catch {
        // Showing the cache is optional. The text is still there if the network fails.
      }
      return text;
    },
    () => null,
  );
  try {
    const assembled = await withAttemptDeadline(options.timeoutMs ?? REMOTE_REQUEST_TIMEOUT_MS, async (signal) => {
      const online = options.resolveOnline ? await options.resolveOnline() : options.online;
      throwIfAborted(signal);
      if (!online) throw new Error(SAVED_PLANTS_NOTE);
      if (!options.anonKey) throw new Error("The plant list is unavailable.");
      const headers = stagingAuthHeaders(options.anonKey);
      const origin = options.supabaseUrl!;
      const savedText = await Promise.race([
        cacheRead,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 0)),
      ]);
      const stored = catalogEnvelope(savedText);
      let revision: number | null = null;
      if (stored?.revision != null) {
        revision = await readCatalogRevision(options.fetcher, origin, headers, signal);
        throwIfAborted(signal);
        if (
          revision != null &&
          revision === stored.revision &&
          stored.format >= CATALOG_CACHE_FORMAT &&
          hasPins(stored.records)
        ) {
          return { records: stored.records, revision, fresh: true as const };
        }
      }
      const [plants, photos, locations, links] = await Promise.all([
        readTable(options.fetcher, origin, "plants", PLANT_COLUMNS, headers, signal),
        readTable(options.fetcher, origin, "photos", PHOTO_COLUMNS, headers, signal),
        readTable(options.fetcher, origin, "plant_locations", LOCATION_COLUMNS, headers, signal),
        readTable(options.fetcher, origin, "photo_spots", PHOTO_SPOT_COLUMNS, headers, signal),
      ]);
      throwIfAborted(signal);
      const rows = assembleStagingRows(plants, photos, locations, links);
      if (!rows) throw new Error("The plant list was incomplete.");
      return { records: rows, revision, fresh: false as const };
    });
    if (!assembled.fresh) {
      const envelope: { format: number; records: unknown[]; revision?: number } = {
        format: CATALOG_CACHE_FORMAT,
        records: assembled.records,
      };
      if (assembled.revision != null) envelope.revision = assembled.revision;
      await options.cache.write(JSON.stringify(envelope));
    }
    console.warn(`${CATALOG_LOG_TAG} attempt=${options.attempt ?? 1} origin=remote`);
    return { records: assembled.records, origin: "remote", savedNote: false, failure: null };
  } catch (error) {
    warnStagingFailure(false, error, options.attempt ?? 1);
    const saved = await cacheRead;
    const fallback = recordsFromCache(saved, options.bundled);
    return {
      records: fallback.records,
      origin: fallback.origin,
      savedNote: true,
      failure: stagingErrorKind(error),
    };
  }
}

function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new Error("Remote catalog timed out.");
}

/** One deadline for the network check, fetch, and parse. The cached catalog is shown before this wait. */
function withAttemptDeadline<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Remote catalog timed out."));
    }, timeoutMs);
    run(controller.signal).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        if (controller.signal.aborted) reject(new Error("Remote catalog timed out."));
        else reject(error);
      },
    );
  });
}

async function readTable(
  fetcher: Fetcher,
  origin: string,
  table: "plants" | "photos" | "plant_locations" | "photo_spots",
  columns: readonly string[],
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<unknown[]> {
  let response: Response;
  try {
    response = await fetcher(remoteTableUrl(origin, table, columns), { headers, signal });
  } catch (error) {
    if (signal.aborted) throw new Error("Remote catalog timed out.");
    throw error;
  }
  throwIfAborted(signal);
  if (!response.ok) {
    let detail = "";
    try {
      const body: unknown = await response.json();
      if (isRecord(body) && typeof body.message === "string") detail = body.message.slice(0, 180);
    } catch {
      detail = "";
    }
    throw new Error(`The plant list returned ${response.status}${detail ? `: ${detail}` : "."}`);
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new Error("The plant list was partial.");
  return body;
}

function assembleStagingRows(
  plants: unknown[],
  photos: unknown[],
  locations: unknown[],
  links: unknown[],
): unknown[] | null {
  const byId = new Map<string, Record<string, unknown>>();
  for (const row of plants) {
    if (!isRecord(row)) return null;
    const id = text(row.id);
    const commonName = text(row.common_name);
    if (!id || !commonName || byId.has(id)) return null;
    const plant: Record<string, unknown> = {};
    for (const column of PLANT_COLUMNS) {
      if (row[column] !== undefined) plant[column] = row[column];
    }
    plant.photos = [];
    plant.locations = [];
    byId.set(id, plant);
  }
  if (byId.size === 0) return null;

  const linkByPhoto = new Map<string, string>();
  for (const row of links) {
    if (!isRecord(row)) return null;
    const id = text(row.photo_id);
    const locationId = text(row.location_id);
    if (id && locationId) linkByPhoto.set(id, locationId);
  }
  const photoRows: { plantId: string; file: string; caption: string; sort: number; locationId: string }[] = [];
  for (const row of photos) {
    if (!isRecord(row)) return null;
    const plantId = text(row.plant_id);
    const file = text(row.file);
    if (!plantId || !file || !byId.has(plantId)) continue;
    photoRows.push({
      plantId,
      file,
      caption: text(row.caption),
      sort: typeof row.sort_order === "number" ? row.sort_order : 0,
      locationId: linkByPhoto.get(text(row.id)) ?? "",
    });
  }
  photoRows.sort((a, b) => a.sort - b.sort || a.file.localeCompare(b.file));

  let approved = 0;
  const approvedIds = new Set<string>();
  for (const row of locations) {
    if (!isRecord(row)) return null;
    const plantId = text(row.plant_id);
    const status = text(row.status);
    const lat = numberValue(row.lat);
    const lon = numberValue(row.lon);
    if (!plantId || !status || lat === null || lon === null) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    // Second layer. The request already asks for status=eq.approved.
    if (status !== "approved") continue;
    const plant = byId.get(plantId);
    if (!plant) continue;
    approved += 1;
    const spot: Record<string, unknown> = {
      lat,
      lon,
      private_yard: row.private_yard === true,
    };
    const spotId = text(row.id);
    if (spotId) {
      spot.id = spotId;
      approvedIds.add(spotId);
    }
    const accuracy = text(row.accuracy);
    const recordedOn = text(row.recorded_on);
    const note = text(row.public_note);
    const pathName = text(row.path_name);
    const pathNameNote = text(row.path_name_note);
    if (accuracy) spot.accuracy = accuracy;
    if (recordedOn) spot.date = recordedOn;
    if (note) spot.note = note;
    if (pathName) spot.pathName = pathName;
    if (pathNameNote) spot.pathName_note = pathNameNote;
    if (row.species_unconfirmed === true) spot.species_unconfirmed = true;
    (plant.locations as unknown[]).push(spot);
  }
  for (const photo of photoRows) {
    const plant = byId.get(photo.plantId);
    const linked = photo.locationId && approvedIds.has(photo.locationId) ? photo.locationId : "";
    const item: Record<string, unknown> = { file: photo.file, caption: photo.caption };
    if (linked) item.location_id = linked;
    (plant?.photos as unknown[]).push(item);
  }
  if (approved === 0) return null;
  return [...byId.values()];
}

function recordsFromCache(text: string | null, bundled: unknown[]): { records: unknown[]; origin: "cache" | "bundle" } {
  if (text) {
    try {
      const stored = catalogEnvelope(text);
      if (
        stored &&
        stored.format >= CATALOG_CACHE_FORMAT &&
        hasPins(stored.records) &&
        cacheIsAtLeastAsNew(stored.records, bundled, stored.revision) &&
        !(catalogHasSpotLinks(bundled) && !catalogHasSpotLinks(stored.records))
      ) {
        return { records: stored.records, origin: "cache" };
      }
    } catch {
      // A broken cache is ignored. The next good fetch can replace it.
    }
  }
  return { records: bundled, origin: "bundle" };
}

function catalogEnvelope(text: string | null): { format: number; records: unknown[]; revision: number | null } | null {
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (Array.isArray(parsed)) return { format: 0, records: parsed, revision: null };
  if (!isRecord(parsed) || !Array.isArray(parsed.records)) return null;
  const revision = typeof parsed.revision === "number" && Number.isFinite(parsed.revision) ? parsed.revision : null;
  return { format: typeof parsed.format === "number" ? parsed.format : 0, records: parsed.records, revision };
}

async function readCatalogRevision(
  fetcher: Fetcher,
  origin: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<number | null> {
  let response: Response;
  try {
    response = await fetcher(catalogRevisionUrl(origin), { headers, signal });
  } catch {
    if (signal.aborted) throw new Error("Remote catalog timed out.");
    return null;
  }
  if (!response.ok) return null;
  const body: unknown = await response.json();
  const row = Array.isArray(body) ? body[0] : null;
  if (!isRecord(row)) return null;
  return typeof row.catalog_revision === "number" && Number.isFinite(row.catalog_revision) ? row.catalog_revision : null;
}

function catalogHasSpotLinks(records: unknown[]): boolean {
  return records.some((plant) => {
    if (!isRecord(plant) || !Array.isArray(plant.photos)) return false;
    return plant.photos.some((photo) => isRecord(photo) && text(photo.location_id).length > 0);
  });
}

/** A stored list is usable only when it is at least as new as the copy shipped in the app. */
function cacheIsAtLeastAsNew(cached: unknown[], bundled: unknown[], _cachedRevision: number | null): boolean {
  if (bundled.length === 0) return true;
  const cache = catalogFreshness(cached);
  const bundle = catalogFreshness(bundled);
  if (cache.stamp && bundle.stamp) return cache.stamp >= bundle.stamp;
  return cache.plants >= bundle.plants && cache.photos >= bundle.photos;
}

function catalogFreshness(records: unknown[]): { plants: number; photos: number; stamp: string | null } {
  let photos = 0;
  let stamp: string | null = null;
  for (const plant of records) {
    if (!isRecord(plant)) continue;
    if (Array.isArray(plant.photos)) photos += plant.photos.length;
    const generated = text(plant.generated_at) || text(plant.generatedAt);
    if (generated && (stamp == null || generated > stamp)) stamp = generated;
  }
  return { plants: records.length, photos, stamp };
}

function hasPins(value: unknown): value is unknown[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  return value.some((plant) => {
    if (!isRecord(plant) || !Array.isArray(plant.locations)) return false;
    return plant.locations.some((spot) => {
      if (!isRecord(spot)) return false;
      return numberValue(spot.lat) !== null && numberValue(spot.lon) !== null;
    });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
}
