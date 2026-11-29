import { describe, expect, it } from "vitest";

import { decideMapFailure, initialMapLoad, mapLogLine, reduceMapMessage, reduceMapTimeout, webViewErrorLine } from "@/components/mapStatus";

describe("map load fallback", () => {
  it("shows the fallback when WebGL is unavailable", () => {
    const next = reduceMapMessage(initialMapLoad(), { type: "error", reason: "webgl", fatal: true });
    expect(next).toEqual({ loaded: false, failed: true, reason: "webgl" });
  });

  it("shows the fallback when a fatal error is posted", () => {
    const next = reduceMapMessage(initialMapLoad(), { type: "error", reason: "map construct", fatal: true });
    expect(next.failed).toBe(true);
    expect(next.reason).toBe("map construct");
  });

  it("shows the fallback when the map never posts map-loaded", () => {
    const next = reduceMapTimeout(initialMapLoad());
    expect(next).toEqual({ loaded: false, failed: true, reason: "timeout" });
  });

  it("keeps the map when map-loaded arrives", () => {
    const loaded = reduceMapMessage(initialMapLoad(), { type: "map-loaded" });
    expect(loaded.failed).toBe(false);
    expect(reduceMapTimeout(loaded).failed).toBe(false);
  });

  it("prints map-loaded, which the fallback timer only consumes", () => {
    expect(mapLogLine({ type: "map-loaded", message: "map-loaded via load" })).toBe("map-loaded via load");
    expect(mapLogLine({ type: "map-loaded" })).toBe("map-loaded");
    expect(mapLogLine({ type: "milestone", name: "sources-added" })).toBe("sources-added");
    expect(mapLogLine({ type: "log", message: "padding-applied top=1" })).toBe("padding-applied top=1");
    expect(mapLogLine({ type: "select" })).toBe("");
  });

  it("retries a webview error, a false offline signal, and the load timeout while the phone is online", () => {
    const start = initialMapLoad();
    const webview = { type: "error", reason: "webview", fatal: true } as const;
    const navigatorOffline = { type: "error", reason: "offline", fatal: true } as const;
    expect(decideMapFailure(start, { kind: "message", message: webview, nativeOnline: true, retriesUsed: 0 })).toEqual({
      state: start,
      retry: true,
    });
    expect(decideMapFailure(start, { kind: "message", message: navigatorOffline, nativeOnline: true, retriesUsed: 1 })).toEqual({
      state: start,
      retry: true,
    });
    expect(decideMapFailure(start, { kind: "timeout", nativeOnline: true, retriesUsed: 0 })).toEqual({
      state: start,
      retry: true,
    });
    expect(decideMapFailure(start, { kind: "timeout", nativeOnline: true, retriesUsed: 2 }).state).toEqual(
      reduceMapTimeout(start),
    );
    expect(decideMapFailure(start, { kind: "message", message: webview, nativeOnline: false, retriesUsed: 0 }).state).toEqual(
      reduceMapMessage(start, webview),
    );
    const loaded = reduceMapMessage(start, { type: "map-loaded" });
    expect(decideMapFailure(loaded, { kind: "message", message: webview, nativeOnline: true, retriesUsed: 0 })).toEqual({
      state: loaded,
      retry: false,
    });
    expect(webViewErrorLine("error", { code: -2, description: "net::ERR_FAILED", url: "https://localhost/" })).toBe(
      "QC.Map webview error code=-2 description=net::ERR_FAILED url=https://localhost/",
    );
    expect(webViewErrorLine("http", { code: 502, description: "Bad Gateway", url: "https://tiles.openfreemap.org/styles/liberty" })).toBe(
      "QC.Map webview http code=502 description=Bad Gateway url=https://tiles.openfreemap.org/styles/liberty",
    );
  });

  it("ignores icon and sprite logs", () => {
    const next = reduceMapMessage(initialMapLoad(), { type: "log", level: "error", message: "icon leaf" });
    expect(next).toEqual(initialMapLoad());
  });
});
