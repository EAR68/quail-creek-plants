import * as Location from "expo-location";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  HOME_LIST_CACHE_MAX_AGE_MS,
  HOME_LIST_LOCATION_WAIT_MS,
  initialHomeListState,
  reduceHomeList,
  type HomeListEvent,
  type HomeListFix,
} from "@/data/homeListOrder";
import {
  LOCATION_DEVICE_WAIT_MS,
  LOCATION_FALLBACK_WAIT_MS,
  LOCATION_FIX_WAIT_MS,
  LOCATION_LAST_KNOWN_WAIT_MS,
  LOCATION_SERVICES_POLL_MS,
  locationAttemptPhase,
  logLocationAttempt,
  warnLocationPhase,
  type LocationPhase,
} from "@/data/locationStrip";
import { readDeviceFix } from "@/services/deviceLocation";
import { spotFixTakenAt } from "@/data/spotGroups";

export type UserLocation = HomeListFix;

export function useOptionalLocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [locationFixedAt, setLocationFixedAt] = useState<number | null>(null);
  const [phase, setPhase] = useState<LocationPhase>("idle");
  const [homeFocused, setHomeFocused] = useState(false);
  const [permission, setPermission] = useState<"granted" | "denied" | "undetermined">("undetermined");
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [permissionKnown, setPermissionKnown] = useState(false);
  const [list, dispatch] = useReducer(reduceHomeList, undefined, initialHomeListState);
  const loggedPhase = useRef<LocationPhase>("idle");
  const phaseRef = useRef<LocationPhase>("idle");
  const mountedRef = useRef(true);
  const readingRef = useRef(false);
  const attemptRef = useRef(0);
  const recheckRef = useRef<() => Promise<void>>(async () => undefined);
  const watches = useRef(createWatchControl());
  const logPhase = useCallback((next: LocationPhase, detail: string) => {
    if (loggedPhase.current === next) return;
    loggedPhase.current = next;
    warnLocationPhase(next, detail);
  }, []);
  const commit = useCallback(
    (fix: UserLocation | null, nextPhase: LocationPhase, detail: string, ageMs?: number | null) => {
      if (!mountedRef.current) return;
      setLocation(fix);
      setLocationFixedAt(fix == null ? null : spotFixTakenAt(Date.now(), ageMs));
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      logPhase(nextPhase, detail);
    },
    [logPhase],
  );

  useEffect(() => {
    const control = watches.current;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      control.stopAll();
    };
  }, []);

  function notePermission(current: { status: string; canAskAgain?: boolean }) {
    const status = current.status === "granted" ? "granted" : current.status === "denied" ? "denied" : "undetermined";
    setPermission(status);
    setCanAskAgain(current.canAskAgain !== false);
    setPermissionKnown(true);
  }

  useEffect(() => {
    const gate = { current: true };
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase, detail: string, ageMs?: number | null) => {
      if (!gate.current) return;
      commit(fix, nextPhase, detail, ageMs);
    };
    Location.getForegroundPermissionsAsync()
      .then(async (current) => {
        if (!gate.current) return;
        notePermission(current);
        if (current.status === "granted") {
          dispatch({ type: "permission", status: "granted" });
          attemptRef.current += 1;
          await readKnownThenCurrent(() => gate.current, publish, dispatch, attemptRef.current, watches.current);
          return;
        }
        if (current.status === "denied") {
          dispatch({ type: "permission", status: "denied" });
          publish(null, "denied", "permission=denied");
          return;
        }
        dispatch({ type: "permission", status: "undetermined" });
      })
      .catch(() => {
        if (!gate.current) return;
        setPermissionKnown(true);
        dispatch({ type: "permission", status: "undetermined" });
      });
    return () => {
      gate.current = false;
    };
  }, [commit]);

  useEffect(() => {
    if (list.pinned !== undefined) return;
    const timer = setTimeout(() => dispatch({ type: "timeout" }), HOME_LIST_LOCATION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [list.pinned]);

  const pinListOrder = useCallback(() => {
    dispatch({ type: "refresh" });
  }, []);

  const noteHomeFocus = useCallback(() => {
    setHomeFocused(true);
    dispatch({ type: "focus" });
  }, []);

  const noteHomeBlur = useCallback(() => {
    setHomeFocused(false);
    watches.current.stopAll();
  }, []);

  const recheckServices = useCallback(async () => {
    if (!mountedRef.current || readingRef.current) return;
    const phaseNow = phaseRef.current;
    if (phaseNow !== "services-off" && phaseNow !== "nofix") return;
    readingRef.current = true;
    try {
      if (phaseNow === "services-off") {
        let servicesEnabled = false;
        try {
          servicesEnabled = await Location.hasServicesEnabledAsync();
        } catch {
          servicesEnabled = false;
        }
        if (!mountedRef.current || phaseRef.current !== "services-off" || !servicesEnabled) return;
      }
      if (!mountedRef.current) return;
      attemptRef.current += 1;
      const attempt = attemptRef.current;
      phaseRef.current = "asking";
      setPhase("asking");
      logPhase("asking", phaseNow === "services-off" ? "services=true" : `attempt=${attempt}`);
      await readKnownThenCurrent(() => mountedRef.current, commit, dispatch, attempt, watches.current);
    } finally {
      readingRef.current = false;
    }
  }, [commit, logPhase]);

  useEffect(() => {
    recheckRef.current = recheckServices;
  }, [recheckServices]);

  useEffect(() => {
    const app = AppState.addEventListener("change", (next) => {
      if (next === "active") void recheckRef.current();
    });
    return () => app.remove();
  }, []);

  useEffect(() => {
    if (!homeFocused || (phase !== "services-off" && phase !== "nofix")) return;
    const timer = setInterval(() => {
      void recheckRef.current();
    }, LOCATION_SERVICES_POLL_MS);
    return () => clearInterval(timer);
  }, [homeFocused, phase]);

  async function showMe() {
    phaseRef.current = "asking";
    setPhase("asking");
    logPhase("asking", "button");
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase, detail: string, ageMs?: number | null) => {
      commit(fix, nextPhase, detail, ageMs);
    };
    try {
      const current = await Location.getForegroundPermissionsAsync();
      notePermission(current);
      let status = current.status;
      if (status !== "granted") {
        const asked = await Location.requestForegroundPermissionsAsync();
        notePermission(asked);
        status = asked.status;
      }
      if (status !== "granted") {
        publish(null, "denied", "permission=denied");
        dispatch({ type: "permission", status: "denied" });
        dispatch({ type: "refresh", fix: null });
        return;
      }
      dispatch({ type: "permission", status: "granted" });
      attemptRef.current += 1;
      await readKnownThenCurrent(() => true, publish, dispatch, attemptRef.current, watches.current);
      dispatch({ type: "refresh" });
    } catch {
      publish(null, "nofix", "error");
      dispatch({ type: "refresh", fix: null });
    }
  }

  function hide() {
    commit(null, "idle", "hide");
    dispatch({ type: "refresh", fix: null });
  }

  const listReady = list.pinned !== undefined;
  const listOrigin = list.pinned === undefined ? null : list.pinned;
  const offerDistanceSort = list.pinned === null && location !== null;

  return {
    location,
    locationFixedAt,
    message: null as string | null,
    busy: phase === "asking",
    phase,
    permission,
    canAskAgain,
    permissionKnown,
    showMe,
    hide,
    listReady,
    listOrigin,
    offerDistanceSort,
    pinListOrder,
    noteHomeFocus,
    noteHomeBlur,
    recheckServices,
  };
}

function deliverFix(
  point: UserLocation,
  ageMs: number | null,
  detail: string,
  publish: (fix: UserLocation | null, phase: LocationPhase, detail: string, ageMs?: number | null) => void,
  dispatch: (event: HomeListEvent) => void,
) {
  dispatch({ type: "cached", fix: point, ageMs });
  dispatch({ type: "fix", fix: point });
  publish(point, "on", detail, ageMs);
}

async function readKnownThenCurrent(
  stillActive: () => boolean,
  publish: (fix: UserLocation | null, phase: LocationPhase, detail: string) => void,
  dispatch: (event: HomeListEvent) => void,
  attempt: number,
  watches: WatchControl,
) {
  let servicesEnabled: boolean | null = null;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    servicesEnabled = null;
  }
  if (!stillActive()) return;
  if (servicesEnabled === false) {
    publish(
      null,
      locationAttemptPhase({ permission: "granted", servicesEnabled, position: "failed" }),
      "services=false",
    );
    dispatch({ type: "timeout" });
    return;
  }

  logLocationAttempt(`attempt=${attempt} device`);
  let device: Awaited<ReturnType<typeof readDeviceFix>> = null;
  try {
    device = await withDeadline(readDeviceFix(), LOCATION_DEVICE_WAIT_MS);
  } catch {
    device = null;
  }
  if (!stillActive()) return;
  if (device && device.ageMs >= 0 && device.ageMs <= HOME_LIST_CACHE_MAX_AGE_MS) {
    logLocationAttempt(`attempt=${attempt} device provider=${device.provider} age=${device.ageMs}`);
    deliverFix(
      { latitude: device.latitude, longitude: device.longitude },
      device.ageMs,
      "fix",
      publish,
      dispatch,
    );
    return;
  }

  let cached: UserLocation | null = null;
  let ageMs: number | null = null;
  logLocationAttempt(`attempt=${attempt} last-known`);
  try {
    const last = await withDeadline(Location.getLastKnownPositionAsync(), LOCATION_LAST_KNOWN_WAIT_MS);
    if (last) {
      cached = { latitude: last.coords.latitude, longitude: last.coords.longitude };
      ageMs = Math.max(0, Date.now() - last.timestamp);
    }
  } catch {
    cached = null;
    ageMs = null;
  }
  if (!stillActive()) return;
  dispatch({ type: "cached", fix: cached, ageMs });

  logLocationAttempt(`attempt=${attempt} current accuracy=balanced`);
  try {
    const position = await withDeadline(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
        mayShowUserSettingsDialog: false,
      }),
      LOCATION_FIX_WAIT_MS,
    );
    if (!stillActive()) return;
    const fix = { latitude: position.coords.latitude, longitude: position.coords.longitude };
    publish(fix, "on", "fix");
    dispatch({ type: "fix", fix });
    return;
  } catch {
    logLocationAttempt(`attempt=${attempt} current accuracy=balanced failed`);
  }
  if (!stillActive()) return;

  const lowest = await requestCurrent(attempt, "lowest", Location.Accuracy.Lowest, LOCATION_FALLBACK_WAIT_MS);
  if (!stillActive()) return;
  if (lowest) {
    publish(lowest, "on", "fix");
    dispatch({ type: "fix", fix: lowest });
    return;
  }

  const high = await requestCurrent(attempt, "high", Location.Accuracy.High, LOCATION_FALLBACK_WAIT_MS);
  if (!stillActive()) return;
  if (high) {
    publish(high, "on", "fix");
    dispatch({ type: "fix", fix: high });
    return;
  }

  logLocationAttempt(`attempt=${attempt} watch accuracy=lowest`);
  const watched = await watchOnce(LOCATION_FALLBACK_WAIT_MS, watches);
  if (!stillActive()) return;
  if (watched) {
    publish(watched, "on", "fix");
    dispatch({ type: "fix", fix: watched });
    return;
  }
  logLocationAttempt(`attempt=${attempt} watch accuracy=lowest failed`);

  if (cached && ageMs !== null && ageMs >= 0 && ageMs <= HOME_LIST_CACHE_MAX_AGE_MS) {
    logLocationAttempt(`attempt=${attempt} last-known age=${ageMs}`);
    deliverFix(cached, ageMs, "fix", publish, dispatch);
    return;
  }

  publish(
    null,
    locationAttemptPhase({ permission: "granted", servicesEnabled, position: "failed" }),
    `fix=failed attempt=${attempt}`,
  );
  dispatch({ type: "timeout" });
}

async function requestCurrent(
  attempt: number,
  label: string,
  accuracy: number,
  waitMs: number,
): Promise<UserLocation | null> {
  logLocationAttempt(`attempt=${attempt} current accuracy=${label}`);
  try {
    const position = await withDeadline(
      Location.getCurrentPositionAsync({
        accuracy,
        mayShowUserSettingsDialog: false,
      }),
      waitMs,
    );
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    logLocationAttempt(`attempt=${attempt} current accuracy=${label} failed`);
    return null;
  }
}

type Watcher = { remove: () => void };

type WatchControl = {
  generation: { current: number };
  watches: Set<Watcher>;
  stopAll: () => void;
};

function createWatchControl(): WatchControl {
  const active = new Set<Watcher>();
  const generation = { current: 0 };
  return {
    generation,
    watches: active,
    stopAll() {
      generation.current += 1;
      for (const watcher of active) watcher.remove();
      active.clear();
    },
  };
}

function onceWatcher(subscription: Watcher): Watcher {
  let removed = false;
  return {
    remove() {
      if (removed) return;
      removed = true;
      subscription.remove();
    },
  };
}

async function watchOnce(waitMs: number, control: WatchControl): Promise<UserLocation | null> {
  const generation = control.generation.current;
  let settled = false;
  let watcher: Watcher | null = null;
  const finish = () => {
    settled = true;
    if (!watcher) return;
    control.watches.delete(watcher);
    watcher.remove();
    watcher = null;
  };
  try {
    const position = await withDeadline(
      new Promise<Awaited<ReturnType<typeof Location.getCurrentPositionAsync>>>((resolve, reject) => {
        Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Lowest,
            mayShowUserSettingsDialog: false,
            timeInterval: 1_000,
            distanceInterval: 0,
          },
          (update) => {
            finish();
            resolve(update);
          },
        ).then(
          (next) => {
            const wrapped = onceWatcher(next);
            if (settled || generation !== control.generation.current) {
              wrapped.remove();
              return;
            }
            watcher = wrapped;
            control.watches.add(wrapped);
          },
          (error: unknown) => {
            settled = true;
            reject(error);
          },
        );
      }),
      waitMs,
    );
    return { latitude: position.coords.latitude, longitude: position.coords.longitude };
  } catch {
    return null;
  } finally {
    finish();
  }
}

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Location fix timed out.")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
