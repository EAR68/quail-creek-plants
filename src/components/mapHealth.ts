/** How long a resumed map may stay silent before we treat the WebView as dead. */
export const MAP_HEARTBEAT_TIMEOUT_MS = 2500;

/** Tile-source reloads after a gap, then we leave the banner up. */
export const MAP_TILE_RETRY_LIMIT = 2;

/** Cap MapLibre's tile cache so a long pan does not grow without a bound. */
export const MAP_TILE_CACHE_LIMIT = 64;

export type MapSnapshot = {
  center: { longitude: number; latitude: number } | null;
  zoom: number | null;
  selectedId: string | null;
  selectedSpot: number | null;
  spotPlantId: string | null;
  spotFocus: { longitude: number; latitude: number } | null;
  reduceMotion: boolean;
  spotPaddingTop: number;
  spotPaddingBottom: number;
};

export function onProcessGone(platform: "android" | "ios"): { reload: true; platform: "android" | "ios" } {
  return { reload: true, platform };
}

export function beginResumeCheck(now: number): { waitingSince: number; ping: true } {
  return { waitingSince: now, ping: true };
}

export function heartbeatArrived(): { waitingSince: null; reload: false } {
  return { waitingSince: null, reload: false };
}

export function resumeCheckTimedOut(
  waitingSince: number | null,
  now: number,
  timeoutMs = MAP_HEARTBEAT_TIMEOUT_MS,
): { reload: boolean } {
  if (waitingSince == null) return { reload: false };
  return { reload: now - waitingSince >= timeoutMs };
}

export function planTileRetry(retries: number, limit = MAP_TILE_RETRY_LIMIT): { retry: boolean; next: number } {
  if (retries >= limit) return { retry: false, next: retries };
  return { retry: true, next: retries + 1 };
}

/** Commands that put the camera, the selection, and spot mode back after a reload. */
export function recoveryCommands(snapshot: MapSnapshot): { name: string; args: unknown[] }[] {
  const commands: { name: string; args: unknown[] }[] = [];
  if (snapshot.spotPlantId && snapshot.spotFocus) {
    commands.push({
      name: "focusOneSpot",
      args: [snapshot.spotFocus.longitude, snapshot.spotFocus.latitude, snapshot.reduceMotion],
    });
  } else if (snapshot.spotPlantId) {
    commands.push({
      name: "focusSpots",
      args: [snapshot.spotPlantId, snapshot.spotPaddingTop, snapshot.spotPaddingBottom],
    });
  } else if (snapshot.center && snapshot.zoom != null) {
    commands.push({
      name: "restoreView",
      args: [snapshot.center.longitude, snapshot.center.latitude, snapshot.zoom],
    });
  }
  if (snapshot.selectedId) {
    commands.push({
      name: "setSelected",
      args: [snapshot.selectedId, true, snapshot.selectedSpot],
    });
  }
  return commands;
}
