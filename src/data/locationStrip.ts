export type LocationPhase = "idle" | "asking" | "on" | "denied" | "services-off" | "nofix" | "found";

/** How long a granted fix request may sit before we say we could not find you. */
export const LOCATION_FIX_WAIT_MS = 15_000;

/** The fused last-known lookup has no native deadline. Do not wait on it forever. */
export const LOCATION_LAST_KNOWN_WAIT_MS = 2_000;

/**
 * expo-location does not emit provider changes. While services are off, or a fix
 * has failed, a focused screen asks again on this interval, inside the 5–10 second window.
 */
export const LOCATION_SERVICES_POLL_MS = 8_000;

/** Shorter wait for a lower-accuracy or watch fallback after the balanced request fails. */
export const LOCATION_FALLBACK_WAIT_MS = 4_000;

/**
 * LocationManager waits 5s for a provider update. This deadline is longer, so a
 * fix that arrives in that last second is still applied.
 */
export const LOCATION_DEVICE_WAIT_MS = 6_000;

export const LOCATION_LOG_TAG = "QC.Location";

export function locationPhaseLine(phase: LocationPhase, detail: string): string {
  const extra = detail.trim();
  return extra.length > 0 ? `${LOCATION_LOG_TAG} phase=${phase} ${extra}` : `${LOCATION_LOG_TAG} phase=${phase}`;
}

export function warnLocationPhase(phase: LocationPhase, detail: string): void {
  console.warn(locationPhaseLine(phase, detail));
}

/** One line per try. Repeated attempts stay visible when the phase does not change. */
export function logLocationAttempt(detail: string): void {
  console.warn(`${LOCATION_LOG_TAG} ${detail}`);
}

export type LocationStrip = {
  message: string;
  action: "ask" | "retry" | "settings" | "location-settings" | "none";
  actionLabel: string | null;
};

export function locationAttemptPhase(input: {
  permission: "granted" | "denied" | "undetermined";
  servicesEnabled: boolean | null;
  position: "pending" | "found" | "failed";
}): LocationPhase {
  if (input.permission === "denied") return "denied";
  if (input.permission !== "granted") return "idle";
  if (input.servicesEnabled === false) return "services-off";
  if (input.position === "found") return "on";
  if (input.position === "failed") return "nofix";
  return "asking";
}

/** The Near Me strip. Permission is asked only from the button, never on its own. */
export function locationStrip(phase: LocationPhase): LocationStrip {
  if (phase === "found") {
    return {
      message: "Location found. Tap Sort by distance.",
      action: "none",
      actionLabel: null,
    };
  }
  if (phase === "asking") {
    return { message: "📍 Finding you…", action: "none", actionLabel: null };
  }
  if (phase === "on") {
    return {
      message: "📍 Using your location. Closest plants first.",
      action: "none",
      actionLabel: null,
    };
  }
  if (phase === "denied") {
    return {
      message: "📍 Location is turned off for this app.",
      action: "settings",
      actionLabel: "Open phone settings",
    };
  }
  if (phase === "services-off") {
    return {
      message: "📍 Location is turned off on this phone.",
      action: "location-settings",
      actionLabel: "Turn on location",
    };
  }
  if (phase === "nofix") {
    return {
      message: "📍 We could not find where you are yet.",
      action: "retry",
      actionLabel: "Try again",
    };
  }
  return {
    message: "📍 Showing all Quail Creek plants, A to Z.",
    action: "ask",
    actionLabel: "Show plants closest to me",
  };
}
