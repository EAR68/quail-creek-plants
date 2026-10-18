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

function online(state: NetworkSnapshot): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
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
}): MapRecoveryPlan {
  const delayMs = mapRetryDelayMs(input.attempt);
  if (!input.failed) return { retry: false, delayMs, nextAttempt: input.attempt };
  if (input.becameReachable) return { retry: true, delayMs: 0, nextAttempt: 0 };
  if (input.elapsedMs >= delayMs) return { retry: true, delayMs, nextAttempt: input.attempt + 1 };
  return { retry: false, delayMs: delayMs - input.elapsedMs, nextAttempt: input.attempt };
}
