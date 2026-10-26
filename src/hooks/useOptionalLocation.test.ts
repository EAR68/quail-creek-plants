import { readFileSync } from "node:fs";
import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as Location from "expo-location";

import { homeListStripPhase, replaceLockOnOriginChange } from "@/data/homeListOrder";
import { LOCATION_FALLBACK_WAIT_MS, LOCATION_SERVICES_POLL_MS, locationStrip } from "@/data/locationStrip";
import { sortByDistance } from "@/data/nearby";
import { useOptionalLocation } from "@/hooks/useOptionalLocation";
import { readDeviceFix } from "@/services/deviceLocation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIX = { latitude: 31.89, longitude: -110.94 };
const PLACED = [
  { id: "agave", commonName: "Agave", locations: [{ latitude: 32.2, longitude: -111.2 }] },
  { id: "creosote-bush", commonName: "Creosote Bush", locations: [FIX] },
];

const appState = vi.hoisted(() => {
  const listeners = new Set<(state: string) => void>();
  return {
    listeners,
    emit(state: string) {
      for (const listener of listeners) listener(state);
    },
  };
});

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      appState.listeners.add(listener);
      return { remove: () => appState.listeners.delete(listener) };
    },
  },
}));

vi.mock("@/services/deviceLocation", () => ({
  readDeviceFix: vi.fn(async () => null),
}));

vi.mock("expo-location", () => ({
  Accuracy: { Lowest: 1, Balanced: 3, High: 4 },
  getForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  requestForegroundPermissionsAsync: vi.fn(() => new Promise(() => undefined)),
  getLastKnownPositionAsync: vi.fn(() => new Promise(() => undefined)),
  getCurrentPositionAsync: vi.fn(() => new Promise(() => undefined)),
  watchPositionAsync: vi.fn(async () => {
    throw new Error("watch unavailable");
  }),
  hasServicesEnabledAsync: vi.fn(async () => true),
}));

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function ProbeView(_props: {
  ready: boolean;
  origin: { latitude: number; longitude: number } | null;
  phase: string;
  showMe: () => Promise<void>;
  noteHomeFocus: () => void;
  noteHomeBlur: () => void;
  recheckServices: () => Promise<void>;
  offerDistanceSort: boolean;
  sortByDistance: () => void;
}) {
  return null;
}

function Probe() {
  const location = useOptionalLocation();
  return createElement(ProbeView, {
    ready: location.listReady,
    origin: location.listOrigin,
    phase: location.phase,
    showMe: location.showMe,
    noteHomeFocus: location.noteHomeFocus,
    noteHomeBlur: location.noteHomeBlur,
    recheckServices: location.recheckServices,
    offerDistanceSort: location.offerDistanceSort,
    sortByDistance: location.pinListOrder,
  });
}

function expectNearestFirst(origin: { latitude: number; longitude: number }) {
  const alphabetical = sortByDistance(PLACED, null).map((row) => row.plant.id);
  const nearest = sortByDistance(PLACED, origin).map((row) => row.plant.id);
  expect(alphabetical).toEqual(["agave", "creosote-bush"]);
  expect(nearest).toEqual(["creosote-bush", "agave"]);
  expect(replaceLockOnOriginChange(alphabetical, "", `${origin.latitude},${origin.longitude}`, nearest)).toEqual(nearest);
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
    appState.listeners.clear();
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
    vi.mocked(Location.watchPositionAsync).mockReset();
    vi.mocked(Location.watchPositionAsync).mockImplementation(async () => {
      throw new Error("watch unavailable");
    });
    vi.mocked(readDeviceFix).mockReset();
    vi.mocked(readDeviceFix).mockResolvedValue(null);
  });

  it("shows the list when the permission check never finishes", async () => {
    vi.useFakeTimers();
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    expect(renderer!.root.findByType(ProbeView).props.ready).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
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

  it("sorts by distance when the first fix fails and a later one arrives", async () => {
    vi.useFakeTimers();
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const view = () => renderer!.root.findByType(ProbeView).props;
    expect(view().phase).toBe("nofix");
    expect(view().origin).toBeNull();
    expect(sortByDistance(PLACED, null).map((row) => row.plant.id)).toEqual(["agave", "creosote-bush"]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_SERVICES_POLL_MS);
    });
    expect(view().phase).toBe("nofix");

    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ coords: FIX } as never);
    await act(async () => {
      view().noteHomeFocus();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_SERVICES_POLL_MS);
    });
    const lines = warn.mock.calls.map((call: unknown[]) => String(call[0]));
    expect(view().phase).toBe("on");
    expect(view().origin).toBeNull();
    expect(view().offerDistanceSort).toBe(true);
    expect(sortByDistance(PLACED, null).map((row) => row.plant.id)).toEqual(["agave", "creosote-bush"]);
    await act(async () => {
      view().sortByDistance();
    });
    expect(view().origin).toEqual(FIX);
    expectNearestFirst(view().origin!);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.stringContaining("QC.Location attempt=1"),
        expect.stringContaining("QC.Location phase=nofix fix=failed"),
        expect.stringContaining("QC.Location attempt=2"),
        expect.stringContaining("QC.Location phase=on fix"),
      ]),
    );
  });

  it("sorts by a device provider fix when the fused request fails", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));
    vi.mocked(readDeviceFix).mockResolvedValue({
      latitude: FIX.latitude,
      longitude: FIX.longitude,
      ageMs: 500,
      provider: "gps",
    });
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.phase).toBe("on");
    expect(probe.origin).toEqual(FIX);
    expectNearestFirst(probe.origin);
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    expect(warn.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual(
      expect.arrayContaining([expect.stringContaining("QC.Location attempt=1 device provider=gps")]),
    );
  });

  it("uses a fresh last-known fix when every current request fails", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-25T15:00:00Z"));
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue({
      coords: FIX,
      timestamp: Date.now() - 1_000,
    } as never);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const probe = renderer!.root.findByType(ProbeView).props;
    expect(probe.phase).toBe("on");
    expect(probe.origin).toEqual(FIX);
    expectNearestFirst(probe.origin);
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

  it("asks for a fix when location services come back in the foreground", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const view = () => renderer!.root.findByType(ProbeView).props;
    expect(view().phase).toBe("services-off");
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();

    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ coords: FIX } as never);
    await act(async () => {
      appState.emit("active");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(view().phase).toBe("on");
    expect(view().origin).toBeNull();
    expect(view().offerDistanceSort).toBe(true);
    await act(async () => {
      view().sortByDistance();
    });
    expect(view().origin).toEqual(FIX);
    expectNearestFirst(view().origin!);
    expect(warn.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual(
      expect.arrayContaining([
        "QC.Location phase=services-off services=false",
        "QC.Location phase=asking services=true",
        "QC.Location phase=on fix",
      ]),
    );
  });

  it("asks for a fix when a focused poll finds location services back on", async () => {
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
    const view = () => renderer!.root.findByType(ProbeView).props;
    expect(view().phase).toBe("services-off");
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ coords: FIX } as never);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_SERVICES_POLL_MS);
    });
    expect(view().phase).toBe("services-off");
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();

    await act(async () => {
      view().noteHomeFocus();
      view().noteHomeBlur();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_SERVICES_POLL_MS);
    });
    expect(view().phase).toBe("services-off");
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();

    await act(async () => {
      view().noteHomeFocus();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_SERVICES_POLL_MS);
    });
    expect(view().phase).toBe("on");
    expect(view().origin).toBeNull();
    expect(view().offerDistanceSort).toBe(true);
    await act(async () => {
      view().sortByDistance();
    });
    expect(view().origin).toEqual(FIX);
    expectNearestFirst(view().origin!);
    expect(warn.mock.calls.map((call: unknown[]) => String(call[0]))).toEqual(
      expect.arrayContaining(["QC.Location phase=asking services=true", "QC.Location phase=on fix"]),
    );
  });

  it("rechecks as soon as the location settings button returns", async () => {
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(false);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const view = () => renderer!.root.findByType(ProbeView).props;
    expect(view().phase).toBe("services-off");

    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ coords: FIX } as never);
    await act(async () => {
      await view().recheckServices();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(view().phase).toBe("on");
    expect(view().origin).toBeNull();
    expect(view().offerDistanceSort).toBe(true);
    await act(async () => {
      view().sortByDistance();
    });
    expect(view().origin).toEqual(FIX);
    expectNearestFirst(view().origin!);
  });

  it("removes the location watcher on deadline, success, unmount, and blur", async () => {
    vi.useFakeTimers();
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));

    async function flushUntilWatch() {
      for (let i = 0; i < 30 && vi.mocked(Location.watchPositionAsync).mock.calls.length === 0; i += 1) {
        await act(async () => {
          await Promise.resolve();
        });
      }
    }

    async function startWatch(
      install: (
        options: unknown,
        callback: (update: { coords: { latitude: number; longitude: number } }) => void,
      ) => Promise<{ remove: () => void }>,
    ) {
      vi.mocked(Location.watchPositionAsync).mockReset();
      vi.mocked(Location.watchPositionAsync).mockImplementation(install as never);
      let renderer: ReturnType<typeof create> | null = null;
      await act(async () => {
        renderer = create(createElement(Probe));
      });
      await flushUntilWatch();
      expect(Location.watchPositionAsync).toHaveBeenCalled();
      return renderer!;
    }

    const lateRemove = vi.fn();
    let resolveLate: (subscription: { remove: () => void }) => void = () => undefined;
    const late = await startWatch(
      () =>
        new Promise((resolve) => {
          resolveLate = resolve;
        }),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(LOCATION_FALLBACK_WAIT_MS);
    });
    await act(async () => {
      resolveLate({ remove: lateRemove });
      await Promise.resolve();
    });
    expect(lateRemove).toHaveBeenCalled();
    await act(async () => {
      late.unmount();
    });

    const earlyRemove = vi.fn();
    let resolveEarly: (subscription: { remove: () => void }) => void = () => undefined;
    let earlyCallback: (update: { coords: { latitude: number; longitude: number } }) => void = () => undefined;
    const early = await startWatch((options, callback) => {
      void options;
      earlyCallback = callback;
      return new Promise((resolve) => {
        resolveEarly = resolve;
      });
    });
    await act(async () => {
      earlyCallback({ coords: FIX });
      await Promise.resolve();
    });
    await act(async () => {
      resolveEarly({ remove: earlyRemove });
      await Promise.resolve();
    });
    expect(earlyRemove).toHaveBeenCalled();
    await act(async () => {
      early.unmount();
    });

    const unmountRemove = vi.fn();
    let resolveUnmount: (subscription: { remove: () => void }) => void = () => undefined;
    const mounted = await startWatch(
      () =>
        new Promise((resolve) => {
          resolveUnmount = resolve;
        }),
    );
    await act(async () => {
      resolveUnmount({ remove: unmountRemove });
      await Promise.resolve();
    });
    expect(unmountRemove).not.toHaveBeenCalled();
    await act(async () => {
      mounted.unmount();
    });
    expect(unmountRemove).toHaveBeenCalled();

    const blurRemove = vi.fn();
    let resolveBlur: (subscription: { remove: () => void }) => void = () => undefined;
    const blurred = await startWatch(
      () =>
        new Promise((resolve) => {
          resolveBlur = resolve;
        }),
    );
    await act(async () => {
      blurred.root.findByType(ProbeView).props.noteHomeBlur();
    });
    await act(async () => {
      resolveBlur({ remove: blurRemove });
      await Promise.resolve();
    });
    expect(blurRemove).toHaveBeenCalled();
    await act(async () => {
      blurred.unmount();
    });
  });

  it("keeps a device fix that arrives after 4 seconds and before the native wait ends", async () => {
    vi.useFakeTimers();
    let resolveDevice: (fix: { latitude: number; longitude: number; ageMs: number; provider: string }) => void = () =>
      undefined;
    vi.mocked(readDeviceFix).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDevice = resolve;
        }),
    );
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error("Current location is unavailable."));
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    for (let i = 0; i < 20 && vi.mocked(readDeviceFix).mock.calls.length === 0; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(readDeviceFix).toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_500);
    });
    await act(async () => {
      resolveDevice({ latitude: FIX.latitude, longitude: FIX.longitude, ageMs: 100, provider: "gps" });
      await Promise.resolve();
      await Promise.resolve();
    });
    const view = renderer!.root.findByType(ProbeView).props;
    expect(view.origin).toEqual(FIX);
    expect(view.phase).toBe("on");
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
    const kotlin = readFileSync(
      "modules/qc-location/android/src/main/java/expo/modules/qclocation/QcLocationModule.kt",
      "utf8",
    );
    const nativeWait = Number(/UPDATE_WAIT_MS = (\d[\d_]*)L/.exec(kotlin)?.[1]?.replaceAll("_", ""));
    const jsWait = Number(
      /LOCATION_DEVICE_WAIT_MS = (\d[\d_]*)/.exec(readFileSync("src/data/locationStrip.ts", "utf8"))?.[1]?.replaceAll(
        "_",
        "",
      ),
    );
    expect(nativeWait).toBe(5_000);
    expect(jsWait).toBeGreaterThan(nativeWait);
    expect(readFileSync("src/hooks/useOptionalLocation.ts", "utf8")).toContain(
      "withDeadline(readDeviceFix(), LOCATION_DEVICE_WAIT_MS)",
    );
  });

  it("paints the in-flight fix once when it arrives before the give-up", async () => {
    vi.useFakeTimers();
    const current = deferred<{ coords: { latitude: number; longitude: number } }>();
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockReturnValue(current.promise as never);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    const view = () => renderer!.root.findByType(ProbeView).props;
    for (let i = 0; i < 20 && vi.mocked(Location.getCurrentPositionAsync).mock.calls.length === 0; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(view().ready).toBe(false);
    expect(view().origin).toBeNull();
    expect(locationStrip(homeListStripPhase(view().ready, view().origin, view().phase)).message).toBe(
      "📍 Finding you…",
    );
    expect(sortByDistance(PLACED, view().origin).map((row) => row.plant.id)).toEqual(["agave", "creosote-bush"]);

    await act(async () => {
      current.resolve({ coords: FIX });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(view().origin).toEqual(FIX);
    expect(view().phase).toBe("on");
    expect(locationStrip(homeListStripPhase(view().ready, view().origin, view().phase)).message).toContain(
      "Closest plants first",
    );
    expectNearestFirst(view().origin);
  });

  async function mountSlowFix() {
    const current = deferred<{ coords: { latitude: number; longitude: number } }>();
    vi.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ status: "granted" } as never);
    vi.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
    vi.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
    vi.mocked(Location.getCurrentPositionAsync).mockReturnValue(current.promise as never);
    let renderer: ReturnType<typeof create> | null = null;
    await act(async () => {
      renderer = create(createElement(Probe));
    });
    for (let i = 0; i < 20 && vi.mocked(Location.getCurrentPositionAsync).mock.calls.length === 0; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    const view = () => renderer!.root.findByType(ProbeView).props;
    return { current, view };
  }

  function paintedIds(origin: { latitude: number; longitude: number } | null) {
    return sortByDistance(PLACED, origin).map((row) => row.plant.id);
  }

  function stripMessage(view: object) {
    const props = view as {
      ready: boolean;
      origin: { latitude: number; longitude: number } | null;
      phase: "idle";
    };
    return locationStrip(homeListStripPhase(props.ready, props.origin, props.phase)).message;
  }

  it("holds the list until a fix at 3 seconds, then paints that order once", async () => {
    vi.useFakeTimers();
    const { current, view } = await mountSlowFix();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(view().ready).toBe(false);
    expect(stripMessage(view())).toBe("📍 Finding you…");

    await act(async () => {
      current.resolve({ coords: FIX });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const first = paintedIds(view().origin);
    expect(view().ready).toBe(true);
    expect(view().origin).toEqual(FIX);
    expect(first).toEqual(["creosote-bush", "agave"]);
    expect(stripMessage(view())).toBe("📍 Using your location. Closest plants first.");
    expect(view().offerDistanceSort).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(paintedIds(view().origin)).toEqual(first);
    expect(stripMessage(view())).toBe("📍 Using your location. Closest plants first.");
  });

  it("holds the list until a fix at 10 seconds, then paints that order once", async () => {
    vi.useFakeTimers();
    const { current, view } = await mountSlowFix();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(view().ready).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_000);
    });
    expect(view().ready).toBe(false);
    expect(stripMessage(view())).toBe("📍 Finding you…");

    await act(async () => {
      current.resolve({ coords: FIX });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    const first = paintedIds(view().origin);
    expect(first).toEqual(["creosote-bush", "agave"]);
    expect(stripMessage(view())).toBe("📍 Using your location. Closest plants first.");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(paintedIds(view().origin)).toEqual(first);
    expect(view().offerDistanceSort).toBe(false);
  });

  it("paints A to Z at 30 seconds and does not re-sort when the fix arrives at 35 seconds", async () => {
    vi.useFakeTimers();
    const { view } = await mountSlowFix();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(view().ready).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_000);
    });
    expect(view().ready).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(view().ready).toBe(true);
    expect(view().origin).toBeNull();
    const first = paintedIds(null);
    expect(first).toEqual(["agave", "creosote-bush"]);
    expect(stripMessage(view())).toBe("📍 Showing all Quail Creek plants, A to Z.");

    vi.mocked(Location.getCurrentPositionAsync).mockResolvedValue({ coords: FIX } as never);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
      await view().recheckServices();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(view().origin).toBeNull();
    expect(paintedIds(view().origin)).toEqual(first);
    expect(stripMessage(view())).toBe("📍 Showing all Quail Creek plants, A to Z.");
    expect(view().offerDistanceSort).toBe(true);
    expect(readFileSync("src/app/(tabs)/index.tsx", "utf8")).toContain("Sort by distance");

    await act(async () => {
      view().sortByDistance();
    });
    expect(view().origin).toEqual(FIX);
    expect(paintedIds(view().origin)).toEqual(["creosote-bush", "agave"]);
    expect(stripMessage(view())).toBe("📍 Using your location. Closest plants first.");
    expect(view().offerDistanceSort).toBe(false);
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
