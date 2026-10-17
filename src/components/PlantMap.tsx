import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { MapCanvas, type MapCanvasHandle } from "@/components/MapCanvas";
import { AppButton, AppText } from "@/components/ui";
import { mapAnnouncement, plantCount } from "@/components/mapAnnouncement";
import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { MAP_LOAD_TIMEOUT_MS, initialMapLoad, reduceMapMessage, reduceMapTimeout, type MapBridgeMessage } from "@/components/mapStatus";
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
  onShowList,
  onRetry,
  fallbackMode = "inline",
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
  onShowList?: () => void;
  onRetry?: () => void;
  /** The map tab draws its own card. Other screens keep the card here. */
  fallbackMode?: "inline" | "parent";
  chrome?: Record<string, number> | null;
  /** On the map tab, point screen readers at Show list. */
  announceList?: boolean;
}) {
  const mapRef = useRef<MapCanvasHandle>(null);
  const label = mapAnnouncement(plantCount(pins.map((pin) => pin.id)), { list: announceList });
  const html = useMemo(() => buildMapHtml(pins, { label }), [label, pins]);
  const [status, setStatus] = useState({ token: html, ...initialMapLoad() });
  if (status.token !== html) {
    setStatus({ token: html, ...initialMapLoad() });
  }
  const ready = status.loaded;
  const failed = status.failed;

  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => {
      setStatus((current) => ({ ...current, ...reduceMapTimeout(current) }));
    }, MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [failed, html, ready]);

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
      const message = JSON.parse(raw) as MapBridgeMessage & {
        id?: string;
        ids?: string[];
      };
      if (message.type === "log" || message.type === "milestone") {
        if (__DEV__) console.warn("[map]", message.message || message.name || "");
        return;
      }
      if (message.type === "map-loaded" || message.type === "error") {
        if (__DEV__ && message.type === "error") console.warn("[map]", message.reason || "error");
        setStatus((current) => ({ ...current, ...reduceMapMessage(current, message) }));
      }
      if (message.type === "ready") setStatus((current) => ({ ...current, loaded: true }));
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

  if (failed && fallbackMode === "parent") {
    return <View style={[styles.frame, fill ? styles.fill : { height }]} />;
  }

  if (failed) {
    return (
      <View style={[styles.fallback, fill ? styles.fill : { minHeight: Math.min(height, 320) }]}>
        <AppText accessibilityRole="header" kind="title2">
          {"The map couldn't load. You can still see every plant in the list."}
        </AppText>
        <AppButton label="Show list" onPress={onShowList} accessibilityLabel="Show list of plants" />
        <AppButton label="Try again" tone="secondary" onPress={onRetry} accessibilityLabel="Try the map again" />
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
        onError={() => setStatus((current) => ({ ...current, ...reduceMapMessage(current, { type: "error", reason: "webview", fatal: true }) }))}
      />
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
