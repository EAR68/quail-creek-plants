import { describe, expect, it } from "vitest";

import {
  MAP_HEARTBEAT_TIMEOUT_MS,
  beginResumeCheck,
  heartbeatArrived,
  onProcessGone,
  planTileRetry,
  recoveryCommands,
  resumeCheckTimedOut,
  type MapSnapshot,
} from "@/components/mapHealth";

const spotMode: MapSnapshot = {
  center: { longitude: -110.94, latitude: 31.89 },
  zoom: 15,
  selectedId: null,
  selectedSpot: null,
  spotPlantId: "ocotillo",
  spotFocus: { longitude: -110.95, latitude: 31.9 },
  reduceMotion: false,
  spotPaddingTop: 80,
  spotPaddingBottom: 220,
};

describe("map process recovery", () => {
  it("reloads when the Android renderer or the iOS content process dies, and puts the view back", () => {
    expect(onProcessGone("android")).toEqual({ reload: true, platform: "android" });
    expect(onProcessGone("ios")).toEqual({ reload: true, platform: "ios" });
    expect(recoveryCommands(spotMode)).toEqual([{ name: "focusOneSpot", args: [-110.95, 31.9, false] }]);
    const browsing: MapSnapshot = {
      ...spotMode,
      spotPlantId: null,
      spotFocus: null,
      selectedId: "ocotillo",
      selectedSpot: 2,
      zoom: 16,
    };
    expect(recoveryCommands(browsing)).toEqual([
      { name: "restoreView", args: [-110.94, 31.89, 16] },
      { name: "setSelected", args: ["ocotillo", true, 2] },
    ]);
    const allSpots: MapSnapshot = { ...spotMode, spotFocus: null };
    expect(recoveryCommands(allSpots)[0]).toEqual({ name: "focusSpots", args: ["ocotillo", 80, 220] });
  });

  it("pings on resume and reloads only when the heartbeat never comes back", () => {
    const started = beginResumeCheck(1_000);
    expect(started).toEqual({ waitingSince: 1_000, ping: true });
    expect(resumeCheckTimedOut(started.waitingSince, 1_000 + MAP_HEARTBEAT_TIMEOUT_MS - 1).reload).toBe(false);
    expect(resumeCheckTimedOut(started.waitingSince, 1_000 + MAP_HEARTBEAT_TIMEOUT_MS).reload).toBe(true);
    const answered = heartbeatArrived();
    expect(answered.reload).toBe(false);
    expect(resumeCheckTimedOut(answered.waitingSince, 9_000).reload).toBe(false);
  });

  it("retries a broken tile layer twice, then stops", () => {
    expect(planTileRetry(0)).toEqual({ retry: true, next: 1 });
    expect(planTileRetry(1)).toEqual({ retry: true, next: 2 });
    expect(planTileRetry(2)).toEqual({ retry: false, next: 2 });
  });
});
