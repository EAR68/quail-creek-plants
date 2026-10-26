import * as Location from "expo-location";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  HOME_LIST_LOCATION_WAIT_MS,
  initialHomeListState,
  reduceHomeList,
  type HomeListEvent,
  type HomeListFix,
} from "@/data/homeListOrder";
import {
  LOCATION_FIX_WAIT_MS,
  LOCATION_LAST_KNOWN_WAIT_MS,
  LOCATION_SERVICES_POLL_MS,
  locationAttemptPhase,
  warnLocationPhase,
  type LocationPhase,
} from "@/data/locationStrip";

export type UserLocation = HomeListFix;

export function useOptionalLocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [phase, setPhase] = useState<LocationPhase>("idle");
  const [homeFocused, setHomeFocused] = useState(false);
  const [list, dispatch] = useReducer(reduceHomeList, undefined, initialHomeListState);
  const loggedPhase = useRef<LocationPhase>("idle");
  const phaseRef = useRef<LocationPhase>("idle");
  const mountedRef = useRef(true);
  const readingRef = useRef(false);
  const recheckRef = useRef<() => Promise<void>>(async () => undefined);
  const logPhase = useCallback((next: LocationPhase, detail: string) => {
    if (loggedPhase.current === next) return;
    loggedPhase.current = next;
    warnLocationPhase(next, detail);
  }, []);
  const commit = useCallback(
    (fix: UserLocation | null, nextPhase: LocationPhase, detail: string) => {
      if (!mountedRef.current) return;
      setLocation(fix);
      phaseRef.current = nextPhase;
      setPhase(nextPhase);
      logPhase(nextPhase, detail);
    },
    [logPhase],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const gate = { current: true };
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase, detail: string) => {
      if (!gate.current) return;
      commit(fix, nextPhase, detail);
    };
    Location.getForegroundPermissionsAsync()
      .then(async (current) => {
        if (!gate.current) return;
        if (current.status === "granted") {
          dispatch({ type: "permission", status: "granted" });
          await readKnownThenCurrent(() => gate.current, publish, dispatch);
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
        if (gate.current) dispatch({ type: "permission", status: "undetermined" });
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
  }, []);

  const recheckServices = useCallback(async () => {
    if (!mountedRef.current || phaseRef.current !== "services-off" || readingRef.current) return;
    readingRef.current = true;
    try {
      let servicesEnabled = false;
      try {
        servicesEnabled = await Location.hasServicesEnabledAsync();
      } catch {
        servicesEnabled = false;
      }
      if (!mountedRef.current || phaseRef.current !== "services-off" || !servicesEnabled) return;
      phaseRef.current = "asking";
      setPhase("asking");
      logPhase("asking", "services=true");
      await readKnownThenCurrent(() => mountedRef.current, commit, dispatch);
      if (!mountedRef.current) return;
      dispatch({ type: "refresh" });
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
    if (phase !== "services-off" || !homeFocused) return;
    const timer = setInterval(() => {
      void recheckRef.current();
    }, LOCATION_SERVICES_POLL_MS);
    return () => clearInterval(timer);
  }, [homeFocused, phase]);

  async function showMe() {
    phaseRef.current = "asking";
    setPhase("asking");
    logPhase("asking", "button");
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase, detail: string) => {
      commit(fix, nextPhase, detail);
    };
    try {
      const current = await Location.getForegroundPermissionsAsync();
      let status = current.status;
      if (status !== "granted") {
        const asked = await Location.requestForegroundPermissionsAsync();
        status = asked.status;
      }
      if (status !== "granted") {
        publish(null, "denied", "permission=denied");
        dispatch({ type: "permission", status: "denied" });
        dispatch({ type: "refresh", fix: null });
        return;
      }
      dispatch({ type: "permission", status: "granted" });
      await readKnownThenCurrent(() => true, publish, dispatch);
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

  return {
    location,
    message: null as string | null,
    busy: phase === "asking",
    phase,
    showMe,
    hide,
    listReady,
    listOrigin,
    pinListOrder,
    noteHomeFocus,
    noteHomeBlur,
    recheckServices,
  };
}

async function readKnownThenCurrent(
  stillActive: () => boolean,
  publish: (fix: UserLocation | null, phase: LocationPhase, detail: string) => void,
  dispatch: (event: HomeListEvent) => void,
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

  let cached: UserLocation | null = null;
  let ageMs: number | null = null;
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
  } catch {
    if (!stillActive()) return;
    publish(
      null,
      locationAttemptPhase({ permission: "granted", servicesEnabled, position: "failed" }),
      "fix=failed",
    );
    dispatch({ type: "timeout" });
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
