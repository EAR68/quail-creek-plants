import * as Location from "expo-location";
import { useCallback, useEffect, useReducer, useState } from "react";

import {
  HOME_LIST_LOCATION_WAIT_MS,
  initialHomeListState,
  reduceHomeList,
  type HomeListEvent,
  type HomeListFix,
} from "@/data/homeListOrder";
import { LOCATION_FIX_WAIT_MS, locationAttemptPhase, type LocationPhase } from "@/data/locationStrip";

export type UserLocation = HomeListFix;

export function useOptionalLocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [phase, setPhase] = useState<LocationPhase>("idle");
  const [list, dispatch] = useReducer(reduceHomeList, undefined, initialHomeListState);

  useEffect(() => {
    const gate = { current: true };
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase) => {
      if (!gate.current) return;
      setLocation(fix);
      setPhase(nextPhase);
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
          publish(null, "denied");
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
  }, []);

  useEffect(() => {
    if (list.pinned !== undefined) return;
    const timer = setTimeout(() => dispatch({ type: "timeout" }), HOME_LIST_LOCATION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [list.pinned]);

  const pinListOrder = useCallback(() => {
    dispatch({ type: "refresh" });
  }, []);

  const noteHomeFocus = useCallback(() => {
    dispatch({ type: "focus" });
  }, []);

  async function showMe() {
    setPhase("asking");
    const publish = (fix: UserLocation | null, nextPhase: LocationPhase) => {
      setLocation(fix);
      setPhase(nextPhase);
    };
    try {
      const current = await Location.getForegroundPermissionsAsync();
      let status = current.status;
      if (status !== "granted") {
        const asked = await Location.requestForegroundPermissionsAsync();
        status = asked.status;
      }
      if (status !== "granted") {
        publish(null, "denied");
        dispatch({ type: "permission", status: "denied" });
        dispatch({ type: "refresh", fix: null });
        return;
      }
      dispatch({ type: "permission", status: "granted" });
      await readKnownThenCurrent(() => true, publish, dispatch);
      dispatch({ type: "refresh" });
    } catch {
      publish(null, "nofix");
      dispatch({ type: "refresh", fix: null });
    }
  }

  function hide() {
    setLocation(null);
    setPhase("idle");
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
  };
}

async function readKnownThenCurrent(
  stillActive: () => boolean,
  publish: (fix: UserLocation | null, phase: LocationPhase) => void,
  dispatch: (event: HomeListEvent) => void,
) {
  let cached: UserLocation | null = null;
  let ageMs: number | null = null;
  try {
    const last = await Location.getLastKnownPositionAsync();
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

  let servicesEnabled: boolean | null = null;
  try {
    servicesEnabled = await Location.hasServicesEnabledAsync();
  } catch {
    servicesEnabled = null;
  }
  if (!stillActive()) return;
  if (servicesEnabled === false) {
    publish(null, locationAttemptPhase({ permission: "granted", servicesEnabled, position: "failed" }));
    dispatch({ type: "timeout" });
    return;
  }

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
    publish(fix, "on");
    dispatch({ type: "fix", fix });
  } catch {
    if (!stillActive()) return;
    publish(null, locationAttemptPhase({ permission: "granted", servicesEnabled, position: "failed" }));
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
