export const TRY_AGAIN_HOLD_MS = 1000;
export const TRYING_LABEL = "Trying…";
export const STILL_NO_CONNECTION = "Still no connection";

export type TryAgainResult = "pending" | "failed" | "loaded";

export type TryAgainState = {
  phase: "idle" | "trying";
  startedAt: number | null;
  announcement: string;
};

export function initialTryAgain(): TryAgainState {
  return { phase: "idle", startedAt: null, announcement: "" };
}

export function pressTryAgain(now: number): TryAgainState {
  return { phase: "trying", startedAt: now, announcement: "" };
}

export function tryAgainLabel(state: TryAgainState): string {
  return state.phase === "trying" ? TRYING_LABEL : "Try again";
}

export function tryAgainDisabled(state: TryAgainState): boolean {
  return state.phase === "trying";
}

/**
 * Trying… stays on screen, but the control stays focusable. A real disabled
 * flag removes it from the tab order and the focus falls back to the page.
 */
export function tryAgainControl(state: TryAgainState): {
  disabled: false;
  busy: boolean;
  accessibilityState: { busy: boolean; disabled: false };
} {
  const busy = state.phase === "trying";
  return { disabled: false, busy, accessibilityState: { busy, disabled: false } };
}

/**
 * A tap holds Trying… for at least a second. Background failures stay quiet
 * because they never enter the trying phase.
 */
export function settleTryAgain(state: TryAgainState, now: number, result: TryAgainResult): TryAgainState {
  if (state.phase !== "trying" || state.startedAt == null) return state;
  if (result === "loaded") return initialTryAgain();
  if (result !== "failed") return state;
  if (now - state.startedAt < TRY_AGAIN_HOLD_MS) return state;
  return { phase: "idle", startedAt: null, announcement: STILL_NO_CONNECTION };
}
