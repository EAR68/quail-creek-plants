/** Three retries after a network failure: 5s, then 15s, then 45s. */
export const STAGING_RETRY_DELAYS_MS = [5_000, 15_000, 45_000] as const;

/** After the immediate reconnect fails, try again at 2s, then 5s, then 15s. */
export const RECONNECT_BACKOFF_MS = [2_000, 5_000, 15_000] as const;

export type StagingErrorKind = "network" | "validation";

export type StagingRetryState = {
  failures: number;
  kind: StagingErrorKind | null;
  inFlight: boolean;
  showingFallback: boolean;
  /** Null on the 5s/15s/45s schedule. A number is the next reconnect backoff step. */
  reconnectStep: number | null;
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
  return { failures: 0, kind: null, inFlight: false, showingFallback: false, reconnectStep: null };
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
  const delay = STAGING_RETRY_DELAYS_MS[input.failures - 1];
  if (delay == null) return { retry: false, delayMs: 0 };
  return { retry: true, delayMs: delay };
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
          reconnectStep: null,
        },
        start: false,
        delayMs: null,
      };
    }
    if (state.reconnectStep != null) {
      const delay = RECONNECT_BACKOFF_MS[state.reconnectStep] ?? null;
      return {
        state: {
          failures: state.failures + 1,
          kind: "network",
          inFlight: false,
          showingFallback: true,
          reconnectStep: delay == null ? null : state.reconnectStep + 1,
        },
        start: false,
        delayMs: delay,
      };
    }
    const failures = state.failures + 1;
    const plan = planStagingRetry({ kind: "network", failures, trigger: "failure" });
    return {
      state: { failures, kind: "network", inFlight: false, showingFallback: true, reconnectStep: null },
      start: false,
      delayMs: plan.retry ? plan.delayMs : null,
    };
  }
  if (!state.showingFallback || state.kind !== "network" || state.inFlight) {
    return { state, start: false, delayMs: null };
  }
  const plan = planStagingRetry({ kind: "network", failures: state.failures, trigger: event.type });
  if (!plan.retry) return { state, start: false, delayMs: null };
  if (event.type === "online") return { state: { ...state, reconnectStep: 0 }, start: true, delayMs: 0 };
  return { state, start: true, delayMs: 0 };
}

export function queueStagingRetry(delayMs: number, run: () => void): { cancel: () => void } {
  const timer = setTimeout(run, delayMs);
  return { cancel: () => clearTimeout(timer) };
}
