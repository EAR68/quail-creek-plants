import { readCatalogEnv } from "@/services/remoteCatalog";
import { callAdminRpc } from "@/services/adminRpc";

export type SpotCheck = { at: string; by: string };

type Row = { location_id?: unknown; confirmed_at?: unknown; last_checked_at?: unknown; last_checked_by?: unknown };

/** The server allows at most 200 ids per call. */
export const SPOT_CHECKS_BATCH = 200;

/**
 * Reads each spot's last check from admin_spot_checks (VC50-06). The badge and
 * "Last checked" line use the confirmation time when there is one, else the
 * latest audited edit. Returns null when the server can't be reached.
 */
export async function fetchSpotChecks(ids: readonly string[], token: string | null): Promise<Record<string, SpotCheck> | null> {
  const env = readCatalogEnv({
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  });
  if (!env.supabaseUrl || !env.anonKey || !token || !ids.length) return null;
  const found: Record<string, SpotCheck> = {};
  for (let start = 0; start < ids.length; start += SPOT_CHECKS_BATCH) {
    const batch = ids.slice(start, start + SPOT_CHECKS_BATCH);
    const result = await callAdminRpc({
      origin: env.supabaseUrl,
      anonKey: env.anonKey,
      accessToken: token,
      name: "admin_spot_checks",
      body: { location_ids: batch },
    });
    if (!result.ok) return null;
    const rows = Array.isArray(result.data) ? (result.data as Row[]) : [];
    for (const row of rows) {
      const id = typeof row.location_id === "string" ? row.location_id : null;
      const at = typeof row.confirmed_at === "string" ? row.confirmed_at : typeof row.last_checked_at === "string" ? row.last_checked_at : null;
      if (!id || !at) continue;
      found[id] = { at, by: typeof row.last_checked_by === "string" && row.last_checked_by ? row.last_checked_by : "Team member" };
    }
  }
  return found;
}

/** Keeps whichever check is newer, so a save made on this phone isn't overwritten by an older read. */
export function mergeSpotChecks(current: Record<string, SpotCheck>, server: Record<string, SpotCheck>): Record<string, SpotCheck> {
  let changed = false;
  const next = { ...current };
  for (const [id, check] of Object.entries(server)) {
    const mine = current[id];
    if (mine && Date.parse(mine.at) >= Date.parse(check.at)) continue;
    if (mine && mine.at === check.at && mine.by === check.by) continue;
    next[id] = check;
    changed = true;
  }
  return changed ? next : current;
}
