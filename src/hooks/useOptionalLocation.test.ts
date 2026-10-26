import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as Location from "expo-location";

import { useOptionalLocation } from "@/hooks/useOptionalLocation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("expo-location", () => ({
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  requestForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  getLastKnownPositionAsync: vi.fn(() => new Promise(() => undefined)),
  getCurrentPositionAsync: vi.fn(() => new Promise(() => undefined)),
  hasServicesEnabledAsync: vi.fn(async () => true),
}));

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function ProbeView(_props: { ready: boolean; origin: unknown; phase: string; showMe: () => Promise<void> }) {
  return null;
}

function Probe() {
  const location = useOptionalLocation();
  return createElement(ProbeView, {
    ready: location.listReady,
    origin: location.listOrigin,
    phase: location.phase,
    showMe: location.showMe,
  });
}

describe("home location wait", () => {
  let warn: ReturnType<typeof vi.spyOn>;

  afterEach(() => {
    warn.mockRestore();
    vi.useRealTimers();
  });

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  beforeEach(() => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockReset();
    vi.mocked(Location.getForegroundPermissionsAsync).mockImplementation(() => new Promise(() => undefined));
    vi.mocked(Location.requestForegroundPermissionsAsync).mockReset();
    vi.mocked(Location.requestForegroundPermissionsAsync).mockImplementation(() => new Promise(() => undefined));
    vi.mocked(Location.getLastKnownPositionAsync).mockReset();
    vi.mocked(Location.getLastKnownPositionAsync).mockImplementation(() => new Promise(() => undefined));
    vi.mocked(Location.getCurrentPositionAsync).mockReset();
    vi.mocked(Location.getCurrentPositionAsync).mockImplementation(() => new Promise(() => undefined));
    vi.mocked(Location.hasServicesEnabledAsync).mockReset();
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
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

  it("says the phone location is off without calling for a fix", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.phase).toBe("services-off");
    expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect(warn.mock.calls.map((call: unknown[]) => String(call[0]))).toContain(
      "QC.Location phase=services-off services=false",
    );
  });

  it("reports the phone location is off while the last known fix never returns", async () => {
    vi.useFakeTimers();
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.phase).toBe("services-off");
    expect(Location.getLastKnownPositionAsync).not.toHaveBeenCalled();
    await act(async () => {
      await renderer!.root.findByType(ProbeView).props.showMe();
    });
    expect(renderer!.root.findByType(ProbeView).props.phase).toBe("services-off");
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();

    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({
      coords: { latitude: 31.89, longitude: -110.94 },
    } as never);
    await act(async () => {
      await renderer!.root.findByType(ProbeView).props.showMe();
      await Promise.resolve();
      await Promise.resolve();
    });
    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.phase).toBe("on");
    expect(probe.origin).toEqual({ latitude: 31.89, longitude: -110.94 });
  });

  it("says it could not find you when permission is granted and the fix fails", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.phase).toBe("nofix");
    expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
  });

  it("keeps a denied permission on its own message", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "denied" } as never);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderer!.root.findByType(ProbeView).props.phase).toBe("denied");
    expect(Location.hasServicesEnabledAsync).not.toHaveBeenCalled();
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });
});
