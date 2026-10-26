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
import { SAVED_PLANTS_NOTE, stagingFailureLine } from "@/services/stagingCatalog";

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
    expect(planStagingRetry({ kind: "network", failures: 4, trigger: "failure" }).retry).toBe(false);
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
    expect(stagingFailureLine(false, tls, 1)).toContain("QC.StagingCatalog attempt=1 timeout=false");
    expect(stagingFailureLine(false, tls, 1)).toContain("SSLException");
    expect(provider).toContain("reduceStagingRetry");
    expect(provider).toContain("AppState");
    expect(provider).toContain("networkBecameReachable");
    expect(provider).toContain("warnStagingFailure(true,");
    expect(provider).not.toContain("setLockedOrder");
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
