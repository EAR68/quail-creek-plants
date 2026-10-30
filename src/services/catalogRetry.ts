/** First three catalog waits after a network failure: 5s, then 15s, then 45s. */
export const STAGING_RETRY_DELAYS_MS = [5_000, 15_000, 45_000] as const;

/** Catalog waits double after that, and never wait longer than this. */
export const CATALOG_RETRY_CAP_MS = 5 * 60 * 1000;

/** Map retries after a failed reconnect: 2s, then 5s, then 15s. */
export const RECONNECT_BACKOFF_MS = [2_000, 5_000, 15_000] as const;

export type StagingErrorKind = "network" | "validation";

export type StagingRetryState = {
  failures: number;
  kind: StagingErrorKind | null;
  inFlight: boolean;
  showingFallback: boolean;
};

export type StagingRetryEvent =
  | { type: "start" }
  | { type: "result"; kind: StagingErrorKind | null; savedNote: boolean }
  | { type: "foreground" }
  | { type: "online" };

export type StagingRetryEffect = {
  state: StagingRetryState;
  /** Begin a fetch now. */
  start: boolean;
  /** Milliseconds until the next fetch. Null cancels a waiting retry. */
  delayMs: number | null;
};

export function initialStagingRetry(): StagingRetryState {
  return { failures: 0, kind: null, inFlight: false, showingFallback: false };
}

/** 5s, 15s, 45s, then double from 45s until {@link CATALOG_RETRY_CAP_MS}. */
export function catalogRetryDelayMs(failures: number): number {
  const step = Math.max(0, Math.floor(failures) - 1);
  const early = STAGING_RETRY_DELAYS_MS[step];
  if (early != null) return early;
  const lastEarly = STAGING_RETRY_DELAYS_MS[STAGING_RETRY_DELAYS_MS.length - 1] ?? CATALOG_RETRY_CAP_MS;
  const grown = lastEarly * 2 ** (step - (STAGING_RETRY_DELAYS_MS.length - 1));
  return Math.min(CATALOG_RETRY_CAP_MS, grown);
}

/** Network and TLS errors can be tried again. A bad catalog payload cannot. */
export function stagingErrorKind(error: unknown): StagingErrorKind {
  const message = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();
  if (message.includes("incomplete") || message.includes("was partial") || message.includes("unavailable")) {
    return "validation";
  }
  const status = message.match(/returned (\d{3})/);
  if (status) {
    const code = Number(status[1]);
    if (code === 408 || code === 429 || code >= 500) return "network";
    if (code >= 400) return "validation";
  }
  return "network";
}

export function planStagingRetry(input: {
  kind: StagingErrorKind;
  failures: number;
  trigger: "failure" | "foreground" | "online";
}): { retry: boolean; delayMs: number } {
  if (input.kind !== "network") return { retry: false, delayMs: 0 };
  if (input.trigger === "foreground" || input.trigger === "online") return { retry: true, delayMs: 0 };
  return { retry: true, delayMs: catalogRetryDelayMs(input.failures) };
}

export function reduceStagingRetry(state: StagingRetryState, event: StagingRetryEvent): StagingRetryEffect {
  if (event.type === "start") {
    if (state.inFlight) return { state, start: false, delayMs: null };
    return { state: { ...state, inFlight: true }, start: true, delayMs: null };
  }
  if (event.type === "result") {
    if (event.kind !== "network" || !event.savedNote) {
      return {
        state: {
          failures: 0,
          kind: event.kind,
          inFlight: false,
          showingFallback: event.savedNote,
        },
        start: false,
        delayMs: null,
      };
    }
    const failures = state.failures + 1;
    const plan = planStagingRetry({ kind: "network", failures, trigger: "failure" });
    return {
      state: { failures, kind: "network", inFlight: false, showingFallback: true },
      start: false,
      delayMs: plan.delayMs,
    };
  }
  if (!state.showingFallback || state.kind !== "network" || state.inFlight) {
    return { state, start: false, delayMs: null };
  }
  return { state: { ...state, failures: 0 }, start: true, delayMs: 0 };
}

export function queueStagingRetry(delayMs: number, run: () => void): { cancel: () => void } {
  const timer = setTimeout(run, delayMs);
  return { cancel: () => clearTimeout(timer) };
}
