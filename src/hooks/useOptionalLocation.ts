import * as Location from "expo-location";
import { useEffect, useState } from "react";

import type { LocationPhase } from "@/data/locationStrip";

export type UserLocation = {
  latitude: number;
  longitude: number;
};

export function useOptionalLocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [phase, setPhase] = useState<LocationPhase>("idle");

  useEffect(() => {
    const gate = { current: true };
    Location.getForegroundPermissionsAsync()
      .then(async (current) => {
        if (!gate.current) return;
        if (current.status === "granted") {
          await readPosition(() => gate.current, setLocation, setPhase);
          return;
        }
        if (current.status === "denied") setPhase("off");
      })
      .catch(() => {
        if (gate.current) setPhase("idle");
      });
    return () => {
      gate.current = false;
    };
  }, []);

  async function showMe() {
    setPhase("asking");
    try {
      const current = await Location.getForegroundPermissionsAsync();
      let status = current.status;
      if (status !== "granted") {
        const asked = await Location.requestForegroundPermissionsAsync();
        status = asked.status;
      }
      if (status !== "granted") {
        setLocation(null);
        setPhase("off");
        return;
      }
      await readPosition(() => true, setLocation, setPhase);
    } catch {
      setLocation(null);
      setPhase("off");
    }
  }

  function hide() {
    setLocation(null);
    setPhase("idle");
  }

  return { location, message: null as string | null, busy: phase === "asking", phase, showMe, hide };
}

async function readPosition(
  stillActive: () => boolean,
  setLocation: (location: UserLocation | null) => void,
  setPhase: (phase: LocationPhase) => void,
) {
  try {
    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    if (!stillActive()) return;
    setLocation({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    });
    setPhase("on");
  } catch {
    if (!stillActive()) return;
    setLocation(null);
    setPhase("off");
  }
}
