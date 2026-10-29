import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { locationAttemptPhase, locationStrip } from "@/data/locationStrip";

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
    expect(locationStrip("denied")).toEqual({
      message: "📍 Location is turned off for this app.",
      action: "settings",
      actionLabel: "Open phone settings",
    });
    expect(locationStrip("services-off")).toEqual({
      message: "📍 Location is turned off on this phone.",
      action: "location-settings",
      actionLabel: "Turn on location",
    });
    expect(locationStrip("nofix")).toEqual({
      message: "📍 We could not find where you are yet.",
      action: "retry",
      actionLabel: "Try again",
    });
    expect(locationStrip("asking")).toEqual({
      message: "📍 Finding you…",
      action: "none",
      actionLabel: null,
    });
  });

  it("tells a denied permission apart from a phone switch and a missing fix", () => {
    expect(
      locationAttemptPhase({ permission: "denied", servicesEnabled: true, position: "failed" }),
    ).toBe("denied");
    expect(
      locationAttemptPhase({ permission: "granted", servicesEnabled: false, position: "failed" }),
    ).toBe("services-off");
    expect(
      locationAttemptPhase({ permission: "granted", servicesEnabled: true, position: "failed" }),
    ).toBe("nofix");
    expect(
      locationAttemptPhase({ permission: "granted", servicesEnabled: true, position: "found" }),
    ).toBe("on");
    expect(locationStrip("denied").message).not.toBe(locationStrip("services-off").message);
    expect(locationStrip("services-off").message).not.toBe(locationStrip("nofix").message);
    expect(locationStrip("nofix").message).not.toBe(locationStrip("idle").message);

    const strip = readFileSync("src/components/LocationStrip.tsx", "utf8");
    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    expect(strip).toContain("Linking.openSettings()");
    expect(strip).toContain('Linking.sendIntent("android.settings.LOCATION_SOURCE_SETTINGS")');
    expect(strip).toContain("onAsk");
    expect(strip).toContain('strip.action === "retry"');
    expect(strip).toContain('strip.action === "location-settings"');
    expect(strip).toContain("openPhoneLocationSettings().then(() => onLocationSettingsReturned())");
    expect(home).toContain("onLocationSettingsReturned={() => void recheckServices()}");
  });
});
