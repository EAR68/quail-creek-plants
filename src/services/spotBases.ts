import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Where the server says a spot is after this admin's own saved edit (VC49-03).
 * The catalog can lag behind a save that flushed in the background, and the
 * next edit must send the server's position as its base, or the server
 * answers spot_changed. `from` is the catalog position at the time, so once
 * the catalog itself moves the spot, the catalog wins again.
 */
export type SpotBase = {
  latitude: number;
  longitude: number;
  revision: number | null;
  from: { latitude: number; longitude: number };
};

export type SpotBases = Record<string, SpotBase>;

export const SPOT_BASES_KEY = "quail-creek.field-check-bases.v1";

const same = (a: number, b: number) => Math.abs(a - b) < 1e-7;

/** The RPC answer for a saved move, undo or confirm: { lat, lon, revision }. */
export function serverPosition(data: unknown): { latitude: number; longitude: number; revision: number | null } | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const latitude = Number(record.lat);
  const longitude = Number(record.lon);
  if (record.lat == null || record.lon == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const revision = Number(record.revision);
  return { latitude, longitude, revision: Number.isFinite(revision) ? revision : null };
}

export function recordBase(
  bases: SpotBases,
  spotId: string,
  data: unknown,
  catalog: { latitude: number; longitude: number } | null,
): SpotBases {
  const position = serverPosition(data);
  if (!position || !catalog) return bases;
  const prior = bases[spotId];
  if (prior && prior.revision != null && position.revision != null && position.revision < prior.revision) return bases;
  return { ...bases, [spotId]: { ...position, from: { latitude: catalog.latitude, longitude: catalog.longitude } } };
}

/** The base to send for a spot: the server's answer while the catalog still shows the old place. */
export function baseFor(bases: SpotBases, spotId: string, catalog: { latitude: number; longitude: number }) {
  const base = bases[spotId];
  if (!base) return catalog;
  if (!same(base.from.latitude, catalog.latitude) || !same(base.from.longitude, catalog.longitude)) return catalog;
  return { latitude: base.latitude, longitude: base.longitude };
}

export async function readSpotBases(): Promise<SpotBases> {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(SPOT_BASES_KEY)) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as SpotBases) : {};
  } catch {
    return {};
  }
}

export async function writeSpotBases(bases: SpotBases): Promise<void> {
  await AsyncStorage.setItem(SPOT_BASES_KEY, JSON.stringify(bases)).catch(() => undefined);
}
