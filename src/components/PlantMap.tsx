import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Network from "expo-network";
import { AppState, StyleSheet, View } from "react-native";

import { MapCanvas, type MapCanvasHandle } from "@/components/MapCanvas";
import { mapFailureCopy } from "@/components/mapFallback";
import { OfflineMapCard, useTryAgain } from "@/components/OfflineMapCard";
import { AppText } from "@/components/ui";
import { TILE_BANNER, tileBannerHideDelay } from "@/components/mapTiles";
import { mapAnnouncement, plantCount } from "@/components/mapAnnouncement";
import type { TryAgainResult } from "@/components/mapRetry";
import { pinStructureKey, pinsForPage } from "@/components/mapPinSync";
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
import {
  MAP_HEARTBEAT_TIMEOUT_MS,
  MAP_READY_TIMEOUT_MS,
  TILE_RECHECK_MS,
  beginResumeCheck,
  heartbeatArrived,
  planTileRetry,
  recoveryCommands,
  resumeCheckTimedOut,
  type MapSnapshot,
} from "@/components/mapHealth";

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
  spotFocus = null,
  reduceMotion = false,
  chrome = null,
  announceList = false,
  fieldCheck = false,
  onPinHold,
  onView,
  centerRequest = null,
  centerPadded = false,
}: {
  pins: MapPinInput[];
  userLocation?: LatLon | null;
  onSelect?: (id: string, spot?: number) => void;
  /** Pins that overlap even at max zoom. `spots` names each pin's plant and spot number. */
  onCluster?: (ids: string[], spots?: { id: string; number: number }[]) => void;
  onSpotList?: () => void;
  /** Zoom this one spot. Other spots of the plant stay on the map. */
  spotFocus?: { longitude: number; latitude: number } | null;
  reduceMotion?: boolean;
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
  /** failed is false when only a glyph or other non-tile fetch failed (VC52-03). */
  onTiles?: (incomplete: boolean, failed?: boolean) => void;
  onShowList?: () => void;
  onRetry?: () => void;
  /** The map tab draws its own card. Other screens keep the card here. */
  fallbackMode?: "inline" | "parent";
  chrome?: MapChromePayload | null;
  /** On the map tab, point screen readers at Show list. */
  announceList?: boolean;
  /** Admins only. Long-press on a pin starts the same move flow as Move pin. */
  fieldCheck?: boolean;
  onPinHold?: (id: string, spot?: number) => void;
  onView?: (point: { latitude: number; longitude: number; gesture?: boolean; zoom?: number }) => void;
  centerRequest?: { latitude: number; longitude: number; token: number } | null;
  centerPadded?: boolean;
}) {
  const mapRef = useRef<MapCanvasHandle>(null);
  const label = mapAnnouncement(plantCount(pins.map((pin) => pin.id)), { list: announceList });
  const pinKey = pinStructureKey(pins);
  const hasPins = pins.length > 0;
  // The page is built once from the first pins. Later pin changes (a queued
  // move, Show all plants) go into the open page through setPins. Reloading
  // the WebView needs the network for the style and tiles, so offline it
  // would cover field check with the map card (VC47-01, VC47-02).
  // Entering or leaving Field check builds a new page, which needs the network
  // for the style and tiles. Offline, keep the loaded page and switch Field check
  // at runtime (setFieldCheck); build the right page once back online (VC54-03).
  const [netOffline, setNetOffline] = useState(false);
  const [pageField, setPageField] = useState(!!fieldCheck);
  if (pageField !== !!fieldCheck && !netOffline) setPageField(!!fieldCheck);
  const page = useMemo(
    () => ({
      html: buildMapHtml(pins.map((pin) => ({ ...pin, checked: false, waiting: false })), { label, fieldCheck: pageField }),
      key: pinKey,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageField, label, hasPins],
  );
  const html = page.html;
  const pushedKey = useRef(page.key);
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
  const [boot, setBoot] = useState(0);
  const recovering = useRef(false);
  // The view to put back after a reload, taken before the new page posts its own framing (VC49-05).
  const recoverySnapshot = useRef<MapSnapshot | null>(null);
  const everReady = useRef(false);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waitingBeat = useRef<number | null>(null);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tileRetries = useRef(0);
  const tilesIncompleteRef = useRef(false);
  // When "Part of the map didn't load" went up, and the pending clear (VC54-04).
  const bannerShownAt = useRef<number | null>(null);
  const bannerHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTilesRef = useRef(onTiles);
  onTilesRef.current = onTiles;
  const viewPoint = useRef<{ longitude: number; latitude: number } | null>(null);
  const viewZoom = useRef<number | null>(null);
  const snapshot = useRef<MapSnapshot>({
    center: null,
    zoom: null,
    selectedId: null,
    selectedSpot: null,
    spotPlantId: null,
    spotFocus: null,
    reduceMotion: false,
    spotPaddingTop: 0,
    spotPaddingBottom: 0,
  });
  snapshot.current = {
    center: viewPoint.current,
    zoom: viewZoom.current,
    selectedId,
    selectedSpot: focusSpot,
    spotPlantId: spotSetId,
    spotFocus,
    reduceMotion,
    spotPaddingTop: spotSetPaddingTop,
    spotPaddingBottom: spotSetPaddingBottom,
  };
  const holdView = useCallback(() => {
    if (!recoverySnapshot.current) {
      recoverySnapshot.current = { ...snapshot.current, center: viewPoint.current, zoom: viewZoom.current };
    }
    recovering.current = true;
  }, []);
  // Rebuilds asked for by a page that stopped painting (VC54-08); capped so a
  // WebView that never paints can't reload forever.
  const paintRebuilds = useRef(0);
  const loseProcess = useCallback((reason: "process-gone" | "heartbeat-missed" | "webgl-lost" | "not-ready" | "not-painting" = "process-gone") => {
    console.warn(`QC.Map reload ${reason}`);
    holdView();
    if (readyTimer.current) clearTimeout(readyTimer.current);
    readyTimer.current = null;
    waitingBeat.current = null;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    setBoot((value) => value + 1);
    setStatus({ token: htmlRef.current, ...initialMapLoad() });
  }, [holdView]);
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
        if (everReady.current) holdView();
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
  }, [holdView]);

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
      if (everReady.current) holdView();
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
      setNetOffline(state.isConnected === false || state.isInternetReachable === false);
      // Back online with a tile gap: ask for the missing tiles at once, hung
      // requests included. "Part of the map didn't load" stays until the page
      // says they loaded (tiles-ready), not before (VC48-04, VC52-02).
      const wasOffline = previous != null && (previous.isConnected === false || previous.isInternetReachable === false);
      const nowOnline = state.isConnected !== false && state.isInternetReachable !== false;
      if (wasOffline && nowOnline && tilesIncompleteRef.current) {
        tileRetries.current = 0;
        mapRef.current?.retryTiles(true);
      }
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
        if (cancelled) return;
        previous = state;
        setNetOffline(state.isConnected === false || state.isInternetReachable === false);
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

  // Before the selection effect: on Show all plants the page gets the new
  // pins first, then clearSpotZoom and setSelected.
  useEffect(() => {
    if (!ready) {
      pushedKey.current = page.key;
      return;
    }
    if (pushedKey.current === pinKey) return;
    pushedKey.current = pinKey;
    mapRef.current?.setPins(pinsForPage(pins));
  }, [page.key, pinKey, pins, ready]);

  function applyRecovery(command: { name: string; args: unknown[] }) {
    const map = mapRef.current;
    if (!map) return;
    if (command.name === "focusOneSpot") {
      const [lon, lat, calm] = command.args as [number, number, boolean];
      map.focusOneSpot(lon, lat, calm);
    } else if (command.name === "focusSpots") {
      const [id, top, bottom] = command.args as [string, number, number];
      map.focusSpots(id, top, bottom);
    } else if (command.name === "restoreView") {
      const [lon, lat, zoom] = command.args as [number, number, number];
      map.restoreView(lon, lat, zoom);
    } else if (command.name === "setSelected") {
      const [id, center, spot] = command.args as [string | null, boolean, number | null];
      map.setSelected(id, center, spot);
    }
  }
  useEffect(() => {
    if (!ready) return;
    everReady.current = true;
    if (recovering.current) {
      recovering.current = false;
      const held = recoverySnapshot.current ?? snapshot.current;
      recoverySnapshot.current = null;
      const commands = recoveryCommands(held);
      if (commands.length) {
        for (const command of commands) applyRecovery(command);
        return;
      }
    }
    if (spotSetId && spotFocus) {
      mapRef.current?.focusOneSpot(spotFocus.longitude, spotFocus.latitude, reduceMotion);
      return;
    }
    if (spotSetId) {
      mapRef.current?.focusSpots(spotSetId, spotSetPaddingTop, spotSetPaddingBottom);
      return;
    }
    mapRef.current?.clearSpotZoom();
    mapRef.current?.setSelected(selectedId, Boolean(focusId && selectedId === focusId), focusSpot);
  }, [focusId, focusSpot, ready, reduceMotion, selectedId, spotFocus, spotSetId, spotSetPaddingBottom, spotSetPaddingTop]);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active" || !statusRef.current.loaded) return;
      const started = beginResumeCheck(Date.now());
      waitingBeat.current = started.waitingSince;
      mapRef.current?.ping();
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
      resumeTimer.current = setTimeout(() => {
        if (!resumeCheckTimedOut(waitingBeat.current, Date.now()).reload) return;
        waitingBeat.current = null;
        loseProcess("heartbeat-missed");
      }, MAP_HEARTBEAT_TIMEOUT_MS);
    });
    return () => {
      subscription.remove();
      if (resumeTimer.current) clearTimeout(resumeTimer.current);
    };
  }, [loseProcess]);

  useEffect(() => () => {
    if (readyTimer.current) clearTimeout(readyTimer.current);
    if (bannerHideTimer.current) clearTimeout(bannerHideTimer.current);
  }, []);

  // A silent drop never flips the phone offline, so nothing else retries the
  // missing tiles. Keep asking while the banner is up, and on return to the app (VC49-05).
  useEffect(() => {
    if (!tilesIncomplete || !ready) return;
    const timer = setInterval(() => mapRef.current?.retryTiles(), TILE_RECHECK_MS);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") mapRef.current?.retryTiles();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [ready, tilesIncomplete]);

  useEffect(() => {
    if (failed) onAvailability?.(false, { network: failureNetwork.current });
    else if (ready) onAvailability?.(true);
  }, [failed, onAvailability, ready]);

  useEffect(() => {
    if (!ready) return;
    mapRef.current?.setFieldCheck(fieldCheck, reduceMotion);
  }, [fieldCheck, ready, reduceMotion]);

  // Post the marks only when they really change: a new array with the same
  // data must not redraw the plants source (VC50-02 render loop).
  const marks = useMemo(
    () => pins.map((pin) => ({ id: pin.id, number: pin.number, checked: pin.checked, waiting: pin.waiting })),
    [pins],
  );
  const marksKey = JSON.stringify(marks);
  const postedMarks = useRef("");
  useEffect(() => {
    if (!ready) {
      postedMarks.current = "";
      return;
    }
    if (postedMarks.current === marksKey) return;
    postedMarks.current = marksKey;
    mapRef.current?.setFieldMarks(marks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marksKey, ready]);

  useEffect(() => {
    if (!ready || !centerRequest) return;
    if (centerPadded) mapRef.current?.focusOneSpot(centerRequest.longitude, centerRequest.latitude, reduceMotion);
    // Field check keeps the live zoom on the page side; viewZoom here can be stale (VC50-05).
    else if (fieldCheck) mapRef.current?.centerSpot(centerRequest.longitude, centerRequest.latitude, reduceMotion);
    else mapRef.current?.restoreView(centerRequest.longitude, centerRequest.latitude, viewZoom.current ?? 18);
  }, [centerPadded, centerRequest, fieldCheck, ready, reduceMotion]);

  function onMessage(raw: string) {
    try {
      const message = JSON.parse(raw) as MapBridgeMessage & {
        id?: string;
        ids?: string[];
        spots?: unknown[];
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
        // A new page: a banner from the old one no longer applies. The new
        // page raises its own if its tiles fail (VC50-03).
        if (bannerHideTimer.current) clearTimeout(bannerHideTimer.current);
        bannerHideTimer.current = null;
        bannerShownAt.current = null;
        if (tilesIncompleteRef.current) {
          tilesIncompleteRef.current = false;
          tileRetries.current = 0;
          setTilesIncomplete(false);
          onTiles?.(false);
        }
        if (readyTimer.current) clearTimeout(readyTimer.current);
        readyTimer.current = setTimeout(() => {
          readyTimer.current = null;
          loseProcess("not-ready");
        }, MAP_READY_TIMEOUT_MS);
        setStatus((current) => {
          const next = { ...current, ...reduceMapMessage(current, message) };
          statusRef.current = next;
          return next;
        });
      }
      if (message.type === "heartbeat") {
        if (__DEV__) console.warn("QC.Map heartbeat");
        const answered = heartbeatArrived();
        waitingBeat.current = answered.waitingSince;
        if (resumeTimer.current) clearTimeout(resumeTimer.current);
      }
      if (message.type === "view") {
        const lng = Number((message as { lng?: number }).lng);
        const lat = Number((message as { lat?: number }).lat);
        const zoom = Number((message as { zoom?: number }).zoom);
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          viewPoint.current = { longitude: lng, latitude: lat };
          onView?.({
            latitude: lat,
            longitude: lng,
            gesture: (message as { gesture?: boolean }).gesture === true,
            ...(Number.isFinite(zoom) ? { zoom } : {}),
          });
        }
        if (Number.isFinite(zoom)) viewZoom.current = zoom;
      }
      if (message.type === "pin-hold" && message.id) {
        void import("expo-haptics")
          .then((Haptics) => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
          .catch(() => undefined);
        const spot = typeof message.spot === "number" ? message.spot : Number(message.spot);
        onPinHold?.(message.id, Number.isFinite(spot) && spot > 0 ? spot : undefined);
        return;
      }
      if (message.type === "webgl-lost") loseProcess("webgl-lost");
      // The page found a dead canvas buffer and restored its WebGL context in place
      // (VC54-08). No rebuild; logged in QA's "QC.Map reload <reason>" form.
      if (message.type === "paint-repair") {
        console.warn(`QC.Map reload ${message.reason === "context-restore" ? "context-restore" : "paint-repair"}`);
        return;
      }
      // The map loaded but the canvas shows nothing: rebuild the page, as opening
      // and closing Field check did (VC54-08).
      if (message.type === "paint-stalled" && paintRebuilds.current < 2) {
        paintRebuilds.current += 1;
        loseProcess("not-painting");
        return;
      }
      if (message.type === "tiles-incomplete") {
        if (bannerHideTimer.current) clearTimeout(bannerHideTimer.current);
        bannerHideTimer.current = null;
        if (!tilesIncompleteRef.current || bannerShownAt.current == null) bannerShownAt.current = Date.now();
        const plan = planTileRetry(tileRetries.current);
        tileRetries.current = plan.next;
        if (plan.retry) mapRef.current?.retryTiles();
        tilesIncompleteRef.current = true;
        setTilesIncomplete(true);
        const reason = (message as { reason?: string }).reason;
        onTiles?.(true, reason !== "glyph");
      }
      if (message.type === "tiles-ready") {
        tileRetries.current = 0;
        tilesIncompleteRef.current = false;
        // Keep the banner up long enough to read before clearing it (VC54-04).
        const clear = () => {
          bannerHideTimer.current = null;
          if (tilesIncompleteRef.current) return;
          bannerShownAt.current = null;
          setTilesIncomplete(false);
          onTilesRef.current?.(false);
        };
        if (bannerHideTimer.current) clearTimeout(bannerHideTimer.current);
        const wait = tileBannerHideDelay(bannerShownAt.current, Date.now());
        if (wait > 0) bannerHideTimer.current = setTimeout(clear, wait);
        else clear();
      }
      if (message.type === "ready") {
        if (readyTimer.current) clearTimeout(readyTimer.current);
        readyTimer.current = null;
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
      if (message.type === "cluster" && Array.isArray(message.ids)) {
        const spots = Array.isArray(message.spots)
          ? (message.spots as unknown[])
              .map((entry) => entry as { id?: unknown; number?: unknown })
              .filter((entry) => typeof entry.id === "string")
              .map((entry) => ({ id: String(entry.id), number: Number(entry.number) || 1 }))
          : undefined;
        if (spots) onCluster?.(message.ids, spots);
        else onCluster?.(message.ids);
      }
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
      key={boot}
      ref={mapRef}
      html={html}
      label={label}
      onMessage={onMessage}
      onProcessGone={() => loseProcess()}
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
