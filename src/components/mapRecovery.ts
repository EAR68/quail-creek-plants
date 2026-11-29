import { RECONNECT_BACKOFF_MS } from "@/services/catalogRetry";

export type NetworkSnapshot = {
  isConnected?: boolean;
  isInternetReachable?: boolean;
};

export type MapRecoveryPlan = {
  retry: boolean;
  delayMs: number;
  nextAttempt: number;
};

/** 2s, 4s, 8s, 16s, then 30s while the map is still down. */
export function mapRetryDelayMs(attempt: number): number {
  const step = Math.max(0, Math.floor(attempt));
  return Math.min(30_000, 2_000 * 2 ** Math.min(step, 4));
}

/** Delay for one step of the post-reconnect schedule, or null when that schedule is finished. */
export function reconnectBackoffMs(step: number): number | null {
  return RECONNECT_BACKOFF_MS[step] ?? null;
}

function online(state: NetworkSnapshot): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

/** Ignore a burst of identical online events. The accepted one retries at once. */
export const CONNECTIVITY_DEBOUNCE_MS = 500;

export function planConnectivityRetry(input: {
  previous: NetworkSnapshot | null;
  next: NetworkSnapshot;
  waiting: boolean;
  now: number;
  lastAt: number | null;
  debounceMs?: number;
}): { retry: boolean; previous: NetworkSnapshot; lastAt: number | null } {
  const debounce = input.debounceMs ?? CONNECTIVITY_DEBOUNCE_MS;
  const previous = input.next;
  if (!input.waiting || !networkBecameReachable(input.previous, input.next)) {
    return { retry: false, previous, lastAt: input.lastAt };
  }
  if (input.lastAt != null && input.now - input.lastAt < debounce) {
    return { retry: false, previous, lastAt: input.lastAt };
  }
  return { retry: true, previous, lastAt: input.now };
}

/** True only on the transition into a reachable connection, not on the first reading. */
export function networkBecameReachable(previous: NetworkSnapshot | null, next: NetworkSnapshot): boolean {
  if (!previous) return false;
  return !online(previous) && online(next);
}

export function planMapRecovery(input: {
  failed: boolean;
  attempt: number;
  elapsedMs: number;
  becameReachable: boolean;
  /** After the immediate reconnect fails, wait 2s, then 5s, then 15s. */
  afterReconnect?: boolean;
}): MapRecoveryPlan {
  const reconnectDelay = input.afterReconnect ? reconnectBackoffMs(input.attempt) : null;
  const delayMs = input.afterReconnect ? (reconnectDelay ?? 0) : mapRetryDelayMs(input.attempt);
  if (!input.failed) return { retry: false, delayMs, nextAttempt: input.attempt };
  if (input.becameReachable) return { retry: true, delayMs: 0, nextAttempt: 0 };
  if (input.afterReconnect && reconnectDelay == null) return { retry: false, delayMs: 0, nextAttempt: input.attempt };
  if (input.elapsedMs >= delayMs) return { retry: true, delayMs, nextAttempt: input.attempt + 1 };
  return { retry: false, delayMs: delayMs - input.elapsedMs, nextAttempt: input.attempt };
}
