import type { LocationPhase } from "@/data/locationStrip";
import { sortByDistance } from "@/data/nearby";
import type { LatLon } from "@/data/distance";

/** How long the home list waits for a first fix before showing A to Z. */
export const HOME_LIST_LOCATION_WAIT_MS = 3000;

export type HomeListFix = LatLon;

export type HomeListEvent =
  | { type: "permission"; status: "granted" | "denied" | "undetermined" }
  | { type: "cached"; fix: HomeListFix | null }
  | { type: "fix"; fix: HomeListFix }
  | { type: "timeout" }
  | { type: "refresh"; fix?: HomeListFix | null }
  | { type: "focus" };

export type HomeListState = {
  permission: "pending" | "granted" | "denied" | "undetermined";
  cached: HomeListFix | null;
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

/** The list paints once. A later fix stays off the list until refresh or a return visit. */
export function reduceHomeList(state: HomeListState, event: HomeListEvent): HomeListState {
  switch (event.type) {
    case "permission": {
      if (event.status === "granted") return { ...state, permission: "granted" };
      return settle({ ...state, permission: event.status }, null);
    }
    case "cached": {
      const next = { ...state, cached: event.fix, sawCache: true };
      if (next.permission !== "granted") return next;
      if (event.fix) return settle(next, event.fix);
      if (next.live) return settle(next, next.live);
      return next;
    }
    case "fix": {
      const next = { ...state, live: event.fix };
      if (next.permission !== "granted" || !next.sawCache || next.cached) return next;
      return settle(next, event.fix);
    }
    case "timeout": {
      if (state.pinned !== undefined) return state;
      if (state.permission === "granted") return settle(state, state.cached ?? state.live);
      return settle(state, null);
    }
    case "refresh": {
      const origin = event.fix !== undefined ? event.fix : (state.live ?? state.cached);
      if (state.pinned === undefined && origin == null && event.fix === undefined) return state;
      const cleared = event.fix === null;
      return {
        ...state,
        live: cleared ? null : state.live,
        cached: cleared ? null : state.cached,
        pinned: origin ?? null,
      };
    }
    case "focus": {
      const focusCount = state.focusCount + 1;
      const next = { ...state, focusCount };
      if (focusCount === 1 || state.pinned === undefined) return next;
      return { ...next, pinned: state.live ?? state.cached };
    }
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
  if (phase === "off") return "off";
  return "idle";
}

function rowIds<T extends ListedPlant>(plants: readonly T[], origin: HomeListFix | null | undefined): readonly string[] | null {
  if (origin === undefined) return null;
  return sortByDistance(plants, origin).map((row) => row.plant.id);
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
