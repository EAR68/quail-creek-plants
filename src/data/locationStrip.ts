export type LocationPhase = "idle" | "asking" | "on" | "off";

export type LocationStrip = {
  message: string;
  action: "ask" | "settings" | "none";
  actionLabel: string | null;
};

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
  if (phase === "off") {
    return {
      message: "📍 Location is turned off for this app.",
      action: "settings",
      actionLabel: "Open phone settings",
    };
  }
  return {
    message: "📍 Showing all Quail Creek plants, A to Z.",
    action: "ask",
    actionLabel: "Show plants closest to me",
  };
}
