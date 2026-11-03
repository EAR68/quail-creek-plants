import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Network from "expo-network";
import { StyleSheet, View } from "react-native";

import { MapCanvas, type MapCanvasHandle } from "@/components/MapCanvas";
import { mapFailureCopy } from "@/components/mapFallback";
import { OfflineMapCard, useTryAgain } from "@/components/OfflineMapCard";
import { AppText } from "@/components/ui";
import { TILE_BANNER } from "@/components/mapTiles";
import { mapAnnouncement, plantCount } from "@/components/mapAnnouncement";
import type { TryAgainResult } from "@/components/mapRetry";
import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import {
  mapRetryDelayMs,
  planConnectivityRetry,
  planMapRecovery,
  reconnectBackoffMs,
  type NetworkSnapshot,
} from "@/components/mapRecovery";
import { MAP_LOAD_TIMEOUT_MS, decideMapFailure, initialMapLoad, mapLogLine, reduceMapMessage, type MapBridgeMessage } from "@/components/mapStatus";
import type { MapChromePayload } from "@/components/safeInset";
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
  focusSpot = null,
  spotSetId = null,
  spotSetPaddingTop = 0,
  spotSetPaddingBottom = 0,
  onAvailability,
  onTiles,
  onShowList,
  onRetry,
  fallbackMode = "inline",
  onCluster,
  onSpotList,
  chrome = null,
  announceList = false,
}: {
  pins: MapPinInput[];
  userLocation?: LatLon | null;
  onSelect?: (id: string, spot?: number) => void;
  onCluster?: (ids: string[]) => void;
  onSpotList?: () => void;
  height?: number;
  fill?: boolean;
  selectedId?: string | null;
  focusId?: string | null;
  focusSpot?: number | null;
  /** Fit every pin of this plant and keep the others on the map. */
  spotSetId?: string | null;
  spotSetPaddingTop?: number;
  spotSetPaddingBottom?: number;
  onAvailability?: (available: boolean, detail?: { network: boolean }) => void;
  onTiles?: (incomplete: boolean) => void;
  onShowList?: () => void;
  onRetry?: () => void;
  /** The map tab draws its own card. Other screens keep the card here. */
  fallbackMode?: "inline" | "parent";
  chrome?: MapChromePayload | null;
  /** On the map tab, point screen readers at Show list. */
  announceList?: boolean;
}) {
  const mapRef = useRef<MapCanvasHandle>(null);
  const label = mapAnnouncement(plantCount(pins.map((pin) => pin.id)), { list: announceList });
  const html = useMemo(() => buildMapHtml(pins, { label }), [label, pins]);
  const [attempt, setAttempt] = useState(0);
  const [tilesIncomplete, setTilesIncomplete] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [cardCopy, setCardCopy] = useState(() => mapFailureCopy({ reason: "timeout" }));
  const [status, setStatus] = useState({ token: html, ...initialMapLoad() });
  const statusRef = useRef(status);
  const retriesUsed = useRef(0);
  const gating = useRef(false);
  const seenHtml = useRef(html);
  const failedRef = useRef(false);
  const failureNetwork = useRef(false);
  const htmlRef = useRef(html);
  if (status.token !== html) {
    setStatus({ token: html, ...initialMapLoad() });
    if (attempt !== 0) setAttempt(0);
  }
  const ready = status.loaded;
  const failed = status.failed;
  const showMessage = failed || (attempt > 0 && !ready);
  const retryResult: TryAgainResult = ready ? "loaded" : failed ? "failed" : "pending";
  const afterReconnect = useRef(false);
  const manualRetry = useTryAgain(retryResult, () => {
    onRetry?.();
    retriesUsed.current = 0;
    afterReconnect.current = false;
    setAttempt(0);
    const next = { token: html, ...initialMapLoad() };
    statusRef.current = next;
    setStatus(next);
  });

  useEffect(() => {
    statusRef.current = status;
    failedRef.current = status.failed;
    htmlRef.current = html;
    if (seenHtml.current === html) return;
    seenHtml.current = html;
    retriesUsed.current = 0;
    afterReconnect.current = false;
  }, [html, status]);

  const gateFailure = useCallback(async (kind: "message" | "timeout", message?: MapBridgeMessage) => {
    if (gating.current || statusRef.current.loaded || statusRef.current.failed) return;
    gating.current = true;
    try {
      let online = true;
      try {
        const state = await Network.getNetworkStateAsync();
        online = state.isConnected !== false && state.isInternetReachable !== false;
      } catch {
        online = true;
      }
      if (statusRef.current.loaded || statusRef.current.failed) return;
      const decision = decideMapFailure(statusRef.current, {
        kind,
        message,
        nativeOnline: online,
        retriesUsed: retriesUsed.current,
      });
      if (decision.retry) {
        retriesUsed.current += 1;
        setGeneration((value) => value + 1);
        mapRef.current?.reload();
        return;
      }
      const copy = mapFailureCopy({
        reason: decision.state.reason,
        code: message?.code,
        description: message?.description,
        nativeOffline: !online,
      });
      failureNetwork.current = copy.network;
      setCardCopy(copy);
      const next = { ...statusRef.current, ...decision.state };
      statusRef.current = next;
      setStatus(next);
    } finally {
      gating.current = false;
    }
  }, []);

  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => {
      void gateFailure("timeout");
    }, MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [failed, gateFailure, generation, html, ready]);

  useEffect(() => {
    if (ready) afterReconnect.current = false;
  }, [ready]);

  useEffect(() => {
    if (!failed) return;
    const reconnecting = afterReconnect.current;
    const delay = reconnecting ? reconnectBackoffMs(attempt) : mapRetryDelayMs(attempt);
    if (delay == null) return;
    const timer = setTimeout(() => {
      const plan = reconnecting
        ? planMapRecovery({ failed: true, attempt, elapsedMs: delay, becameReachable: false, afterReconnect: true })
        : planMapRecovery({ failed: true, attempt, elapsedMs: delay, becameReachable: false });
      if (!plan.retry) return;
      setAttempt(plan.nextAttempt);
      setStatus({ token: html, ...initialMapLoad() });
    }, delay);
    return () => clearTimeout(timer);
  }, [attempt, failed, html]);

  useEffect(() => {
    let cancelled = false;
    Network.getNetworkStateAsync()
      .then((state) => {
        if (cancelled) return;
        const offline = state.isConnected === false || state.isInternetReachable === false;
        if (!offline) return;
        void gateFailure("message", { type: "error", reason: "offline", fatal: true });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [gateFailure]);

  useEffect(() => {
    let previous: NetworkSnapshot | null = null;
    let lastAt: number | null = null;
    let cancelled = false;
    const retryNow = () => {
      if (!failedRef.current) return;
      retriesUsed.current = 0;
      afterReconnect.current = true;
      setAttempt(0);
      const next = { token: htmlRef.current, ...initialMapLoad() };
      statusRef.current = next;
      failedRef.current = false;
      setStatus(next);
      setGeneration((value) => value + 1);
      mapRef.current?.reload();
    };
    const onState = (state: NetworkSnapshot) => {
      const plan = planConnectivityRetry({
        previous,
        next: state,
        waiting: failedRef.current,
        now: Date.now(),
        lastAt,
      });
      previous = plan.previous;
      if (!plan.retry) return;
      lastAt = plan.lastAt;
      retryNow();
    };
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!cancelled) previous = state;
      })
      .catch(() => undefined);
    const subscription = Network.addNetworkStateListener(onState);
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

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
    if (spotSetId) {
      mapRef.current?.focusSpots(spotSetId, spotSetPaddingTop, spotSetPaddingBottom);
      return;
    }
    mapRef.current?.clearSpotZoom();
    mapRef.current?.setSelected(selectedId, Boolean(focusId && selectedId === focusId), focusSpot);
  }, [focusId, focusSpot, ready, selectedId, spotSetId, spotSetPaddingBottom, spotSetPaddingTop]);

  useEffect(() => {
    if (failed) onAvailability?.(false, { network: failureNetwork.current });
    else if (ready) onAvailability?.(true);
  }, [failed, onAvailability, ready]);

  function onMessage(raw: string) {
    try {
      const message = JSON.parse(raw) as MapBridgeMessage & {
        id?: string;
        ids?: string[];
        spot?: number | string | null;
      };
      const line = mapLogLine(message);
      if (line && (message.type === "error" || __DEV__)) console.warn("[map]", line);
      if (message.type === "log" || message.type === "milestone") return;
      if (message.type === "error") {
        const fatal = message.fatal === true || message.reason === "library" || message.reason === "webgl";
        if (fatal) {
          void gateFailure("message", message);
          return;
        }
      }
      if (message.type === "map-loaded") {
        setStatus((current) => {
          const next = { ...current, ...reduceMapMessage(current, message) };
          statusRef.current = next;
          return next;
        });
      }
      if (message.type === "tiles-incomplete") {
        setTilesIncomplete(true);
        onTiles?.(true);
      }
      if (message.type === "tiles-ready") {
        setTilesIncomplete(false);
        onTiles?.(false);
      }
      if (message.type === "ready") {
        setStatus((current) => {
          const next = { ...current, loaded: true };
          statusRef.current = next;
          return next;
        });
      }
      if (message.type === "select" && message.id) {
        const spot = typeof message.spot === "number" ? message.spot : Number(message.spot);
        onSelect?.(message.id, Number.isFinite(spot) && spot > 0 ? spot : undefined);
      }
      if (message.type === "cluster" && Array.isArray(message.ids)) onCluster?.(message.ids);
      if (message.type === "spot-list") onSpotList?.();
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

  const canvas = (
    <MapCanvas
      ref={mapRef}
      html={html}
      label={label}
      onMessage={onMessage}
      onError={(detail) => {
        void gateFailure("message", {
          type: "error",
          reason: "webview",
          fatal: true,
          code: detail.code,
          description: detail.description,
        });
      }}
    />
  );

  return (
    <View
      style={[styles.frame, fill ? styles.fill : { height }]}
      accessibilityLabel={showMessage ? undefined : label}
    >
      {showMessage && failed ? null : canvas}
      {fallbackMode === "inline" && tilesIncomplete && ready && !showMessage ? (
        <View pointerEvents="none" accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.tileBanner}>
          <AppText>{TILE_BANNER}</AppText>
        </View>
      ) : null}
      {showMessage && fallbackMode !== "parent" ? (
        <View style={styles.fallbackOverlay}>
          <OfflineMapCard
            scroll
            heading={cardCopy.heading}
            body={cardCopy.body}
            tryLabel={manualRetry.label}
            tryBusy={manualRetry.busy}
            announcement={manualRetry.announcement}
            onShowList={onShowList}
            onTryAgain={manualRetry.press}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    backgroundColor: colors.sandDeep,
    position: "relative",
  },
  tileBanner: {
    position: "absolute",
    top: 0,
    left: 16,
    right: 16,
    zIndex: 3,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 12,
    padding: 8,
  },
  fallbackOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 2,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.card,
    padding: 16,
    gap: 8,
    justifyContent: "center",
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
