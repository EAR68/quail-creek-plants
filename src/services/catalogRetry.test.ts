import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { plants as bundledPlants } from "@/data/catalog";
import { initialCatalogPublish, reduceCatalogPublish } from "@/data/catalogPublish";
import { stableRowOrder } from "@/data/homeListOrder";
import {
  STAGING_RETRY_DELAYS_MS,
  initialStagingRetry,
  planStagingRetry,
  reduceStagingRetry,
  stagingErrorKind,
} from "@/services/catalogRetry";
import { SAVED_PLANTS_NOTE, stagingFailureLine } from "@/services/remoteCatalog";

const tls = new Error("fetch failed: javax.net.ssl.SSLException: Unable to parse TLS packet header");

describe("staging catalog retry", () => {
  it("retries a TLS failure on a short backoff, then clears the banner when staging arrives", () => {
    expect(stagingErrorKind(tls)).toBe("network");
    expect(stagingErrorKind(new Error("Staging catalog was incomplete."))).toBe("validation");
    expect(stagingErrorKind(new Error("Staging plants was partial."))).toBe("validation");
    expect(stagingErrorKind(new Error("Staging plants returned 400."))).toBe("validation");
    expect(stagingErrorKind(new Error("Staging catalog is unavailable."))).toBe("validation");
    expect(stagingErrorKind(new Error("Staging plants returned 503."))).toBe("network");
    expect(stagingErrorKind(new Error("Staging catalog is offline."))).toBe("network");
    expect([...STAGING_RETRY_DELAYS_MS]).toEqual([5_000, 15_000, 45_000]);
    expect(planStagingRetry({ kind: "validation", failures: 1, trigger: "failure" })).toEqual({
      retry: false,
      delayMs: 0,
    });
    expect(planStagingRetry({ kind: "validation", failures: 1, trigger: "foreground" }).retry).toBe(false);
    expect(planStagingRetry({ kind: "network", failures: 1, trigger: "failure" })).toEqual({
      retry: true,
      delayMs: 5_000,
    });
    expect(planStagingRetry({ kind: "network", failures: 2, trigger: "failure" }).delayMs).toBe(15_000);
    expect(planStagingRetry({ kind: "network", failures: 3, trigger: "failure" }).delayMs).toBe(45_000);
    expect(planStagingRetry({ kind: "network", failures: 4, trigger: "failure" })).toEqual({
      retry: true,
      delayMs: 90_000,
    });
    expect(planStagingRetry({ kind: "network", failures: 4, trigger: "foreground" })).toEqual({
      retry: true,
      delayMs: 0,
    });
    expect(planStagingRetry({ kind: "network", failures: 4, trigger: "online" })).toEqual({
      retry: true,
      delayMs: 0,
    });

    let catalog = reduceCatalogPublish(initialCatalogPublish(true, bundledPlants), { type: "timeout" });
    expect(catalog.savedNote).toBe(true);
    expect(SAVED_PLANTS_NOTE.toLowerCase()).not.toContain("saved");
    let retry = reduceStagingRetry(initialStagingRetry(), { type: "start" });
    expect(retry.start).toBe(true);
    retry = reduceStagingRetry(retry.state, { type: "result", kind: "network", savedNote: true });
    expect(retry.delayMs).toBe(5_000);
    expect(retry.state.showingFallback).toBe(true);
    expect(catalog.savedNote).toBe(true);

    const before = catalog.plants.map((plant) => plant.id);
    const staging = bundledPlants.map((plant) =>
      plant.id === "ocotillo" ? { ...plant, commonName: "Staging Ocotillo" } : plant,
    );
    catalog = reduceCatalogPublish(catalog, { type: "resolved", plants: staging, savedNote: false });
    retry = reduceStagingRetry(retry.state, { type: "result", kind: null, savedNote: false });
    expect(catalog.savedNote).toBe(false);
    expect(retry.state.showingFallback).toBe(false);
    expect(retry.delayMs).toBeNull();
    expect(retry.start).toBe(false);
    expect(stableRowOrder(before, catalog.plants.map((plant) => plant.id))).toEqual(before);
    expect(catalog.plants.find((plant) => plant.id === "ocotillo")?.commonName).toBe("Staging Ocotillo");

    const home = readFileSync("src/app/(tabs)/index.tsx", "utf8");
    expect(home.match(/setLockedOrder\(null\)/g)).toHaveLength(1);
    const provider = readFileSync("src/state/CatalogProvider.tsx", "utf8");
    expect(stagingFailureLine(false, tls, 1)).toContain("QC.Catalog attempt=1 timeout=false");
    expect(stagingFailureLine(false, tls, 1)).toContain("SSLException");
    expect(provider).toContain("reduceStagingRetry");
    expect(provider).toContain("AppState");
    expect(provider).toContain("planConnectivityRetry");
    expect(provider).toContain("warnStagingFailure(true,");
    expect(provider).not.toContain("setLockedOrder");
  });

  it("keeps retrying after eight network failures and caps the wait near five minutes", () => {
    let state = initialStagingRetry();
    const delays: number[] = [];
    for (let attempt = 1; attempt <= 12; attempt += 1) {
      const started = reduceStagingRetry(state, { type: "start" });
      expect(started.start).toBe(true);
      const failed = reduceStagingRetry(started.state, { type: "result", kind: "network", savedNote: true });
      expect(failed.start).toBe(false);
      expect(failed.delayMs).not.toBeNull();
      expect(failed.delayMs).toBeGreaterThan(0);
      expect(failed.delayMs).toBeLessThanOrEqual(5 * 60 * 1000);
      delays.push(failed.delayMs ?? 0);
      state = failed.state;
    }
    expect(delays[0]).toBe(5_000);
    expect(delays[1]).toBe(15_000);
    expect(delays[2]).toBe(45_000);
    expect(delays[7]).toBeGreaterThan(0);
    expect(delays[11]).toBe(5 * 60 * 1000);
    for (let index = 1; index < delays.length; index += 1) {
      expect(delays[index]).toBeGreaterThanOrEqual(delays[index - 1] ?? 0);
    }
  });

  it("retries immediately and resets the backoff when connectivity returns or the app is foregrounded", () => {
    const backedOff = (steps: number) => {
      let state = initialStagingRetry();
      for (let attempt = 0; attempt < steps; attempt += 1) {
        const started = reduceStagingRetry(state, { type: "start" });
        state = reduceStagingRetry(started.state, { type: "result", kind: "network", savedNote: true }).state;
      }
      return state;
    };
    for (const trigger of ["online", "foreground"] as const) {
      const waiting = backedOff(6);
      const resumed = reduceStagingRetry(waiting, { type: trigger });
      expect(resumed.start).toBe(true);
      expect(resumed.delayMs).toBe(0);
      expect(resumed.state.failures).toBe(0);
      const started = reduceStagingRetry(resumed.state, { type: "start" });
      const again = reduceStagingRetry(started.state, { type: "result", kind: "network", savedNote: true });
      expect(again.delayMs).toBe(5_000);
    }
  });

  it("does not start a second catalog fetch while one is already in flight", () => {
    const first = reduceStagingRetry(initialStagingRetry(), { type: "start" });
    expect(first.start).toBe(true);
    expect(reduceStagingRetry(first.state, { type: "start" }).start).toBe(false);

    const failed = reduceStagingRetry(first.state, { type: "result", kind: "network", savedNote: true });
    const running = reduceStagingRetry(failed.state, { type: "start" });
    expect(running.start).toBe(true);
    expect(reduceStagingRetry(running.state, { type: "online" })).toMatchObject({ start: false, delayMs: null });
    expect(reduceStagingRetry(running.state, { type: "foreground" })).toMatchObject({ start: false, delayMs: null });
    expect(reduceStagingRetry(running.state, { type: "start" }).start).toBe(false);
  });

  it("does not schedule another fetch after a schema failure", () => {
    const failed = reduceStagingRetry(initialStagingRetry(), {
      type: "result",
      kind: "validation",
      savedNote: true,
    });
    expect(failed.delayMs).toBeNull();
    expect(failed.start).toBe(false);
    const foreground = reduceStagingRetry(failed.state, { type: "foreground" });
    expect(foreground.start).toBe(false);
    const online = reduceStagingRetry(failed.state, { type: "online" });
    expect(online.start).toBe(false);
  });
});
