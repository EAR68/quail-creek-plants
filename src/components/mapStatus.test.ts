import { describe, expect, it } from "vitest";

import { initialMapLoad, reduceMapMessage, reduceMapTimeout } from "@/components/mapStatus";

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

  it("ignores icon and sprite logs", () => {
    const next = reduceMapMessage(initialMapLoad(), { type: "log", level: "error", message: "icon leaf" });
    expect(next).toEqual(initialMapLoad());
  });
});
