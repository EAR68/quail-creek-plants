import * as Location from "expo-location";
import { useState } from "react";

export type UserLocation = {
  latitude: number;
  longitude: number;
};

export function useOptionalLocation() {
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function showMe() {
    setBusy(true);
    setMessage(null);
    try {
      const current = await Location.getForegroundPermissionsAsync();
      let status = current.status;
      if (status !== "granted") {
        const asked = await Location.requestForegroundPermissionsAsync();
        status = asked.status;
      }
      if (status !== "granted") {
        setLocation(null);
        setMessage(
          "Location is off. You can still use the lists and the map. Distances stay hidden until you allow location.",
        );
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      setMessage("Your location stays on this phone. It is not saved.");
    } catch {
      setMessage("We couldn't find your location. The map and the list still work.");
    } finally {
      setBusy(false);
    }
  }

  function hide() {
    setLocation(null);
    setMessage("Your location is hidden.");
  }

  return { location, message, busy, showMe, hide };
}
