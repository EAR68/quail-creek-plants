import { describe, expect, it } from "vitest";

import { initialMapLoad, reduceMapMessage } from "@/components/mapStatus";
import {
  CONNECTIVITY_DEBOUNCE_MS,
  mapRetryDelayMs,
  networkBecameReachable,
  planConnectivityRetry,
  planMapRecovery,
} from "@/components/mapRecovery";
import { bundledCatalog } from "@/services/catalogSource";
import { initialStagingRetry, reduceStagingRetry } from "@/services/catalogRetry";

describe("connectivity retry", () => {
  it("retries immediately when the network returns, including after scheduled retries, and debounces repeats", () => {
    let retry = reduceStagingRetry(initialStagingRetry(), { type: "start" });
    for (let step = 0; step < 4; step += 1) {
      retry = reduceStagingRetry(retry.state, { type: "result", kind: "network", savedNote: true });
    }
    expect(retry.delayMs).toBeNull();
    expect(retry.start).toBe(false);
    const back = reduceStagingRetry(retry.state, { type: "online" });
    expect(back.start).toBe(true);
    expect(back.delayMs).toBe(0);

    const offline = { isConnected: false, isInternetReachable: false };
    const online = { isConnected: true, isInternetReachable: true };
    const first = planConnectivityRetry({
      previous: offline,
      next: online,
      waiting: true,
      now: 1_000,
      lastAt: null,
    });
    expect(first.retry).toBe(true);
    const repeat = planConnectivityRetry({
      previous: offline,
      next: online,
      waiting: true,
      now: first.lastAt! + 50,
      lastAt: first.lastAt,
    });
    expect(repeat.retry).toBe(false);
    const later = planConnectivityRetry({
      previous: offline,
      next: online,
      waiting: true,
      now: first.lastAt! + CONNECTIVITY_DEBOUNCE_MS,
      lastAt: first.lastAt,
    });
    expect(later.retry).toBe(true);
    expect(planConnectivityRetry({ previous: offline, next: online, waiting: false, now: 5_000, lastAt: null }).retry).toBe(
      false,
    );
  });
});

describe("map recovery", () => {
  it("replaces a blank map when the style or the library fails before the first load", () => {
    const offline = reduceMapMessage(initialMapLoad(), { type: "error", reason: "offline", fatal: true });
    expect(offline).toEqual({ loaded: false, failed: true, reason: "offline" });
    const style = reduceMapMessage(initialMapLoad(), {
      type: "error",
      reason: "Failed to load style",
      fatal: true,
    });
    expect(style.failed).toBe(true);
    const afterLoad = reduceMapMessage(
      { loaded: true, failed: false, reason: "" },
      { type: "error", reason: "Failed to fetch tile", fatal: true },
    );
    expect(afterLoad.failed).toBe(false);
  });

  it("retries on its own when the connection comes back, and backs off while it stays down", () => {
    expect(mapRetryDelayMs(0)).toBe(2000);
    expect(mapRetryDelayMs(1)).toBe(4000);
    expect(mapRetryDelayMs(2)).toBe(8000);
    expect(mapRetryDelayMs(8)).toBe(30000);

    expect(networkBecameReachable(null, { isConnected: true, isInternetReachable: true })).toBe(false);
    expect(networkBecameReachable({ isConnected: false }, { isConnected: true, isInternetReachable: true })).toBe(
      true,
    );
    expect(
      networkBecameReachable(
        { isConnected: true, isInternetReachable: false },
        { isConnected: true, isInternetReachable: true },
      ),
    ).toBe(true);
    expect(
      networkBecameReachable(
        { isConnected: true, isInternetReachable: true },
        { isConnected: true, isInternetReachable: true },
      ),
    ).toBe(false);

    expect(
      planMapRecovery({ failed: true, attempt: 1, elapsedMs: 4000, becameReachable: false }),
    ).toEqual({ retry: true, delayMs: 4000, nextAttempt: 2 });
    expect(
      planMapRecovery({ failed: true, attempt: 3, elapsedMs: 1000, becameReachable: true }),
    ).toEqual({ retry: true, delayMs: 0, nextAttempt: 0 });
    expect(
      planMapRecovery({ failed: false, attempt: 2, elapsedMs: 99999, becameReachable: true }),
    ).toEqual({ retry: false, delayMs: 8000, nextAttempt: 2 });
  });

  it("still lists plants when the map cannot reach the network", () => {
    const plants = bundledCatalog.listPlants();
    expect(plants.length).toBeGreaterThan(0);
    expect(plants.some((plant) => plant.id === "ocotillo")).toBe(true);
  });
});
