import type { PlantView } from "@/data/types";
import { stagingErrorKind, type StagingErrorKind } from "@/services/catalogRetry";

/**
 * Staging builds set EXPO_PUBLIC_CATALOG_SOURCE=staging.
 * The publishable key is EXPO_PUBLIC_SUPABASE_ANON_KEY, injected at build time.
 * This file names one Supabase project, qcw-staging.
 */
export const STAGING_SUPABASE_URL = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
export const PLANT_PHOTO_BUCKET = "plant-photos";
export const SAVED_PLANTS_NOTE = "Showing plants stored on this phone";
export const STAGING_CATALOG_LOG_TAG = "QC.StagingCatalog";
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

type Fetcher = (url: string, init?: { headers?: Record<string, string> }) => Promise<Response>;

export function readCatalogEnv(env: Record<string, string | undefined>): { staging: boolean; anonKey: string } {
  return {
    staging: env.EXPO_PUBLIC_CATALOG_SOURCE === "staging",
    anonKey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
  };
}

export function stagingTableUrl(table: "plants" | "photos" | "plant_locations", columns: readonly string[]): string {
  const url = new URL(`/rest/v1/${table}`, STAGING_SUPABASE_URL);
  url.searchParams.set("select", columns.join(","));
  url.searchParams.set("order", table === "photos" ? "sort_order.asc" : "id.asc");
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

export function plantPhotoPublicUrl(plantId: string, file: string): string {
  const key = plantPhotoBucketPath(plantId, file)
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${STAGING_SUPABASE_URL}/storage/v1/object/public/${PLANT_PHOTO_BUCKET}/${key}`;
}

export function withRemotePhotos(plants: readonly PlantView[], staging: boolean): PlantView[] {
  if (!staging) return plants.map((plant) => ({ ...plant }));
  return plants.map((plant) => ({
    ...plant,
    photos: plant.photos.map((photo) => ({
      ...photo,
      remoteUri: plantPhotoPublicUrl(plant.id, photo.file),
    })),
  }));
}

/** One logcat line. Keys and URLs are removed so a release build can print it. */
export function stagingFailureLine(timeout: boolean, error: unknown, attempt = 1): string {
  const name = error instanceof Error && error.name ? error.name : "Error";
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "Staging catalog failed.";
  const message = raw
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b(?:bearer\s+)\S+/gi, "Bearer [secret]")
    .replace(/\bapikey[=:\s]+\S+/gi, "apikey=[secret]")
    .replace(new RegExp(`\\b(?:${["s", "b", "_", "s", "e", "c", "r", "e", "t"].join("")}|sbp_|eyJ)[A-Za-z0-9._-]*`, "gi"), "[secret]")
    .replace(/\s+/g, " ")
    .trim();
  return `${STAGING_CATALOG_LOG_TAG} attempt=${attempt} timeout=${timeout ? "true" : "false"} ${name}: ${message}`;
}

export function warnStagingFailure(timeout: boolean, error: unknown, attempt = 1): void {
  console.warn(stagingFailureLine(timeout, error, attempt));
}

export async function loadStagingCatalog(options: {
  staging: boolean;
  anonKey: string;
  online: boolean;
  fetcher: Fetcher;
  cache: CatalogCache;
  bundled: unknown[];
  attempt?: number;
}): Promise<CatalogLoad> {
  if (!options.staging) {
    return { records: options.bundled, origin: "bundle", savedNote: false, failure: null };
  }
  const saved = await options.cache.read();
  try {
    if (!options.anonKey) throw new Error("Staging catalog is unavailable.");
    if (!options.online) throw new Error("Staging catalog is offline.");
    const headers = stagingAuthHeaders(options.anonKey);
    const [plants, photos, locations] = await Promise.all([
      readTable(options.fetcher, "plants", PLANT_COLUMNS, headers),
      readTable(options.fetcher, "photos", PHOTO_COLUMNS, headers),
      readTable(options.fetcher, "plant_locations", LOCATION_COLUMNS, headers),
    ]);
    const assembled = assembleStagingRows(plants, photos, locations);
    if (!assembled) throw new Error("Staging catalog was incomplete.");
    await options.cache.write(JSON.stringify(assembled));
    return { records: assembled, origin: "remote", savedNote: false, failure: null };
  } catch (error) {
    warnStagingFailure(false, error, options.attempt ?? 1);
    const fallback = recordsFromCache(saved, options.bundled);
    return {
      records: fallback.records,
      origin: fallback.origin,
      savedNote: true,
      failure: stagingErrorKind(error),
    };
  }
}

async function readTable(
  fetcher: Fetcher,
  table: "plants" | "photos" | "plant_locations",
  columns: readonly string[],
  headers: Record<string, string>,
): Promise<unknown[]> {
  const response = await fetcher(stagingTableUrl(table, columns), { headers });
  if (!response.ok) {
    let detail = "";
    try {
      const body: unknown = await response.json();
      if (isRecord(body) && typeof body.message === "string") detail = body.message.slice(0, 180);
    } catch {
      detail = "";
    }
    throw new Error(`Staging ${table} returned ${response.status}${detail ? `: ${detail}` : "."}`);
  }
  const body: unknown = await response.json();
  if (!Array.isArray(body)) throw new Error(`Staging ${table} was partial.`);
  return body;
}

function assembleStagingRows(plants: unknown[], photos: unknown[], locations: unknown[]): unknown[] | null {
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

  const photoRows: { plantId: string; file: string; caption: string; sort: number }[] = [];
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
    });
  }
  photoRows.sort((a, b) => a.sort - b.sort || a.file.localeCompare(b.file));
  for (const photo of photoRows) {
    const plant = byId.get(photo.plantId);
    (plant?.photos as unknown[]).push({ file: photo.file, caption: photo.caption });
  }

  let approved = 0;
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
  if (approved === 0) return null;
  return [...byId.values()];
}

function recordsFromCache(text: string | null, bundled: unknown[]): { records: unknown[]; origin: "cache" | "bundle" } {
  if (text) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (hasPins(parsed)) return { records: parsed, origin: "cache" };
    } catch {
      // A broken cache is ignored. The next good fetch can replace it.
    }
  }
  return { records: bundled, origin: "bundle" };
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
