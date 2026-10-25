import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as Location from "expo-location";

import { useOptionalLocation } from "@/hooks/useOptionalLocation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  requestForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  getLastKnownPositionAsync: vi.fn(() => new Promise(() => undefined)),
  getCurrentPositionAsync: vi.fn(() => new Promise(() => undefined)),
}));

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function ProbeView(_props: { ready: boolean; origin: unknown }) {
  return null;
}

function Probe() {
  const location = useOptionalLocation();
  return createElement(ProbeView, {
    ready: location.listReady,
    origin: location.listOrigin,
  });
}

describe("home location wait", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the list when the permission check never finishes", async () => {
    vi.useFakeTimers();
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });

    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.ready).toBe(true);
    expect(probe.origin).toBeNull();
  });

  it("waits for the live fix and keeps a stale cache off the list order", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-25T15:00:00Z"));
    const permission = deferred<{ status: string }>();
    const last = deferred<{ coords: { latitude: number; longitude: number }; timestamp: number } | null>();
    const current = deferred<{ coords: { latitude: number; longitude: number }; timestamp: number }>();
    vi.mocked(Location.getForegroundPermissionsAsync).mockReturnValue(permission.promise as never);
    vi.mocked(Location.getLastKnownPositionAsync).mockReturnValue(last.promise as never);
    vi.mocked(Location.getCurrentPositionAsync).mockReturnValue(current.promise as never);

    const stale = { latitude: 31.897963575098814, longitude: -110.943407 };
    const live = { latitude: 31.893080150572725, longitude: -110.94339 };
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);

    await act(async () => {
      permission.resolve({ status: "granted" });
      await Promise.resolve();
    });
    await act(async () => {
      last.resolve({ coords: stale, timestamp: Date.now() - 120_000 });
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);

    await act(async () => {
      current.resolve({ coords: live, timestamp: Date.now() });
      await Promise.resolve();
      await Promise.resolve();
    });
    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.ready).toBe(true);
    expect(probe.origin).toEqual(live);
    expect(probe.origin).not.toEqual(stale);
  });

  it("pins a cache that is under a minute old and within 100 m of the fix", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-25T15:00:00Z"));
    const permission = deferred<{ status: string }>();
    const last = deferred<{ coords: { latitude: number; longitude: number }; timestamp: number } | null>();
    const current = deferred<{ coords: { latitude: number; longitude: number }; timestamp: number }>();
    vi.mocked(Location.getForegroundPermissionsAsync).mockReturnValue(permission.promise as never);
    vi.mocked(Location.getLastKnownPositionAsync).mockReturnValue(last.promise as never);
    vi.mocked(Location.getCurrentPositionAsync).mockReturnValue(current.promise as never);

    const recent = { latitude: 31.89, longitude: -110.94 };
    const live = { latitude: 31.89 + 40 / 111_320, longitude: -110.94 };
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    await act(async () => {
      permission.resolve({ status: "granted" });
      await Promise.resolve();
    });
    await act(async () => {
      last.resolve({ coords: recent, timestamp: Date.now() - 1_000 });
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);
    await act(async () => {
      current.resolve({ coords: live, timestamp: Date.now() });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.origin).toEqual(recent);
  });
});
