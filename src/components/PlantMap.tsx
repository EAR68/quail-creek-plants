import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { MapCanvas, type MapCanvasHandle } from "@/components/MapCanvas";
import { AppText } from "@/components/ui";
import { mapAnnouncement, plantCount } from "@/components/mapAnnouncement";
import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { colors } from "@/theme/colors";

type LatLon = { latitude: number; longitude: number };

export function PlantMap({
  pins,
  userLocation,
  onSelect,
  height = 360,
  fill = false,
  selectedId = null,
  focusId = null,
  onAvailability,
  onCluster,
  chrome = null,
  announceList = false,
}: {
  pins: MapPinInput[];
  userLocation?: LatLon | null;
  onSelect?: (id: string) => void;
  onCluster?: (ids: string[]) => void;
  height?: number;
  fill?: boolean;
  selectedId?: string | null;
  focusId?: string | null;
  onAvailability?: (available: boolean) => void;
  chrome?: Record<string, number> | null;
  /** On the map tab, point screen readers at Show list. */
  announceList?: boolean;
}) {
  const mapRef = useRef<MapCanvasHandle>(null);
  const label = mapAnnouncement(plantCount(pins.map((pin) => pin.id)), { list: announceList });
  const html = useMemo(() => buildMapHtml(pins, { label }), [label, pins]);
  const [status, setStatus] = useState({ token: html, ready: false, failed: false });
  const [webError, setWebError] = useState("");
  if (status.token !== html) {
    setStatus({ token: html, ready: false, failed: false });
  }
  const ready = status.ready;
  const failed = status.failed;

  useEffect(() => {
    if (!ready || !userLocation) return;
    mapRef.current?.setUserLocation(userLocation.latitude, userLocation.longitude);
  }, [ready, userLocation]);

  useEffect(() => {
    if (!ready || !chrome) return;
    mapRef.current?.setChrome(chrome);
  }, [chrome, ready]);

  useEffect(() => {
    if (!ready) return;
    mapRef.current?.setSelected(selectedId, Boolean(focusId && selectedId === focusId));
  }, [focusId, ready, selectedId]);

  useEffect(() => {
    if (failed) onAvailability?.(false);
    else if (ready) onAvailability?.(true);
  }, [failed, onAvailability, ready]);

  function onMessage(raw: string) {
    try {
      const message = JSON.parse(raw) as {
        type?: string;
        id?: string;
        ids?: string[];
        reason?: string;
        level?: string;
        message?: string;
      };
      if (message.type === "log" && message.message) {
        if (__DEV__) {
          console.error(`[map] ${message.message}`);
          setWebError(message.message);
        }
        return;
      }
      if (message.type === "ready") setStatus((current) => ({ ...current, ready: true }));
      if (message.type === "error" && message.reason === "library") {
        setStatus((current) => ({ ...current, failed: true }));
      }
      if (message.type === "select" && message.id) onSelect?.(message.id);
      if (message.type === "cluster" && Array.isArray(message.ids)) onCluster?.(message.ids);
    } catch {
      // Ignore messages that are not from our map page.
    }
  }

  if (pins.length === 0) {
    return (
      <View style={styles.fallback}>
        <AppText>No saved spot for this plant yet.</AppText>
      </View>
    );
  }

  if (failed) {
    return (
      <View style={[styles.fallback, { minHeight: Math.min(height, 220) }]}>
        <AppText accessibilityRole="header" kind="heading">
          Map unavailable
        </AppText>
        <AppText>
          The street map needs an internet connection. The places listed on this page are saved on
          your phone and still work.
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.frame, fill ? styles.fill : { height }]} accessibilityLabel={label}>
      <MapCanvas
        ref={mapRef}
        html={html}
        label={label}
        onMessage={onMessage}
        onError={() => setStatus((current) => ({ ...current, failed: true }))}
      />
      {__DEV__ && webError ? (
        <View pointerEvents="none" style={styles.devError}>
          <AppText kind="caption">{webError}</AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    backgroundColor: colors.sandDeep,
  },
  fill: {
    flex: 1,
    minHeight: 480,
  },
  devError: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 210,
    backgroundColor: colors.card,
    borderRadius: 8,
    padding: 8,
  },
  fallback: {
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    padding: 16,
    gap: 8,
    justifyContent: "center",
  },
});
