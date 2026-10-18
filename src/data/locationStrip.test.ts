import { describe, expect, it } from "vitest";

import { locationStrip } from "@/data/locationStrip";

describe("near me location strip", () => {
  it("explains each permission state", () => {
    expect(locationStrip("idle")).toEqual({
      message: "📍 Showing all Quail Creek plants, A to Z.",
      action: "ask",
      actionLabel: "Show plants closest to me",
    });
    expect(locationStrip("on")).toEqual({
      message: "📍 Using your location. Closest plants first.",
      action: "none",
      actionLabel: null,
    });
    expect(locationStrip("off")).toEqual({
      message: "📍 Location is turned off for this app.",
      action: "settings",
      actionLabel: "Open phone settings",
    });
    expect(locationStrip("asking")).toEqual({
      message: "📍 Finding you…",
      action: "none",
      actionLabel: null,
    });
  });
});
