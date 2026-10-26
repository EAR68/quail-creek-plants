export type LocationPhase = "idle" | "asking" | "on" | "denied" | "services-off" | "nofix";

/** How long a granted fix request may sit before we say we could not find you. */
export const LOCATION_FIX_WAIT_MS = 15_000;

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
