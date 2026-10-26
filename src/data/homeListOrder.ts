import { distanceMeters, type LatLon } from "@/data/distance";
import type { LocationPhase } from "@/data/locationStrip";
import { sortByDistance } from "@/data/nearby";

/** How long the home list waits for a first fix before showing A to Z. */
export const HOME_LIST_LOCATION_WAIT_MS = 3000;

/** A cached fix may sort the list only when it is this recent and this close to the live fix. */
export const HOME_LIST_CACHE_MAX_AGE_MS = 60_000;
export const HOME_LIST_CACHE_MAX_DRIFT_M = 100;

export type HomeListFix = LatLon;

export type HomeListEvent =
  | { type: "permission"; status: "granted" | "denied" | "undetermined" }
  | { type: "cached"; fix: HomeListFix | null; ageMs?: number | null }
  | { type: "fix"; fix: HomeListFix }
  | { type: "timeout" }
  | { type: "refresh"; fix?: HomeListFix | null }
  | { type: "focus" };

export type HomeListState = {
  permission: "pending" | "granted" | "denied" | "undetermined";
  cached: HomeListFix | null;
  cacheAgeMs: number | null;
  sawCache: boolean;
  live: HomeListFix | null;
  /** undefined until the list is allowed to appear. null is the A-to-Z order. */
  pinned: HomeListFix | null | undefined;
  focusCount: number;
};

type ListedPlant = {
  id: string;
  commonName: string;
  locations: readonly LatLon[];
};

export type HomeListFrame = {
  /** null while the rows are still hidden. */
  ids: readonly string[] | null;
};

export function initialHomeListState(): HomeListState {
  return {
    permission: "pending",
    cached: null,
    cacheAgeMs: null,
    sawCache: false,
    live: null,
    pinned: undefined,
    focusCount: 0,
  };
}

function settle(state: HomeListState, origin: HomeListFix | null): HomeListState {
  if (state.pinned !== undefined) return state;
  return { ...state, pinned: origin };
}

function cacheAccepted(cached: HomeListFix | null, fix: HomeListFix | null, ageMs: number | null): boolean {
  if (!cached || !fix || ageMs === null || ageMs < 0 || ageMs > HOME_LIST_CACHE_MAX_AGE_MS) return false;
  return distanceMeters(cached, fix) <= HOME_LIST_CACHE_MAX_DRIFT_M;
}

/** Pin once we have a granted permission, a cache answer, and a live fix. A stale cache does not win. */
function consider(state: HomeListState): HomeListState {
  if (state.pinned !== undefined || state.permission !== "granted" || !state.sawCache || !state.live) return state;
  if (cacheAccepted(state.cached, state.live, state.cacheAgeMs)) return settle(state, state.cached);
  return settle(state, state.live);
}

/**
 * The list paints once. The first fix may replace an A-to-Z pin. A later fix
 * stays off the list until pull-to-refresh.
 */
export function reduceHomeList(state: HomeListState, event: HomeListEvent): HomeListState {
  switch (event.type) {
    case "permission": {
      if (event.status !== "granted") return settle({ ...state, permission: event.status }, null);
      return consider({ ...state, permission: "granted" });
    }
    case "cached": {
      return consider({
        ...state,
        cached: event.fix,
        sawCache: true,
        cacheAgeMs: event.ageMs ?? null,
      });
    }
    case "fix": {
      const next = { ...state, live: event.fix };
      if (state.pinned === undefined) return consider(next);
      if (state.pinned === null && state.permission === "granted") return { ...next, pinned: event.fix };
      return next;
    }
    case "timeout": {
      if (state.pinned !== undefined) return state;
      if (state.permission === "granted") return settle(state, state.live);
      return settle(state, null);
    }
    case "refresh": {
      const origin = event.fix !== undefined ? event.fix : state.live;
      if (state.pinned === undefined && origin == null && event.fix === undefined) return state;
      const cleared = event.fix === null;
      return {
        ...state,
        live: cleared ? null : state.live,
        cached: cleared ? null : state.cached,
        cacheAgeMs: cleared ? null : state.cacheAgeMs,
        pinned: origin ?? null,
      };
    }
    case "focus":
      return { ...state, focusCount: state.focusCount + 1 };
    default:
      return state;
  }
}

/** Strip copy follows the order on screen, not a fix that arrived after the list settled. */
export function homeListStripPhase(
  ready: boolean,
  origin: HomeListFix | null,
  phase: LocationPhase,
): LocationPhase {
  if (!ready) return "asking";
  if (origin) return "on";
  if (phase === "denied" || phase === "services-off" || phase === "nofix" || phase === "asking") return phase;
  return "idle";
}

/**
 * A catalog update keeps the locked order. A new location origin replaces it,
 * so "Show plants closest to me" can sort the rows the user already sees.
 */
export function replaceLockOnOriginChange(
  locked: readonly string[] | null,
  previousKey: string,
  nextKey: string,
  sorted: readonly string[] | null,
): readonly string[] | null {
  if (previousKey !== nextKey) return sorted;
  return locked;
}

function rowIds<T extends ListedPlant>(plants: readonly T[], origin: HomeListFix | null | undefined): readonly string[] | null {
  if (origin === undefined) return null;
  return sortByDistance(plants, origin).map((row) => row.plant.id);
}

/**
 * After the first settled order, a later catalog keeps that order.
 * Plants that were not on screen are added at the end, in the new order.
 */
export function stableRowOrder(previous: readonly string[] | null, next: readonly string[]): string[] {
  if (!previous || previous.length === 0) return [...next];
  const coming = new Set(next);
  const kept = previous.filter((id) => coming.has(id));
  if (kept.length === 0) return [...next];
  const keptSet = new Set(kept);
  const added = next.filter((id) => !keptSet.has(id));
  return [...kept, ...added];
}

function sameIds(left: readonly string[] | null, right: readonly string[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

/** One frame per visible order. Hidden waits collapse, and a repeat of the same order does not count. */
export function homeListFrames<T extends ListedPlant>(
  plants: readonly T[],
  events: readonly HomeListEvent[],
): HomeListFrame[] {
  let state = initialHomeListState();
  const frames: HomeListFrame[] = [];
  const push = (next: HomeListState) => {
    state = next;
    const ids = rowIds(plants, state.pinned);
    const previous = frames[frames.length - 1];
    if (previous && sameIds(previous.ids, ids)) return;
    frames.push({ ids });
  };
  push(state);
  for (const event of events) push(reduceHomeList(state, event));
  return frames;
}
