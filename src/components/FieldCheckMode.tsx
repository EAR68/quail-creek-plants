import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Network from "expo-network";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

import {
  HOLD_HINT,
  HOLD_HINT_KEY,
  HOLD_REPEAT_MS,
  arrowAccessibilityLabel,
  arrowDirectionFor,
  checkedSpotToday,
  freshSaveToken,
  moveDraftAfterMapMove,
  gpsAccuracyCopy,
  holdHintVisible,
  lastCheckedLine,
  moveInstruction,
  moveModeAnnouncement,
  nextHoldHintCount,
  movedMeters,
  needsLargeMoveConfirm,
  nudgeCoordinate,
  pinMoveAccessibility,
  saveTimedOut,
  stepAccessibilityLabel,
  undoToastVisible,
  wholeMeters,
  type ArrowDirection,
} from "@/data/fieldCheck";
import { visibleSpots } from "@/data/plantSpots";
import type { PlantView } from "@/data/types";
import { adminErrorCopy, callAdminRpc } from "@/services/adminRpc";
import {
  FIELD_QUEUE_KEY,
  enqueueFieldEdit,
  queueForUser,
  retryFieldEdit,
  undoQueuedEdit,
  type FieldQueueItem,
} from "@/services/fieldQueue";
import { readCatalogEnv } from "@/services/remoteCatalog";
import { StatusBar } from "expo-status-bar";

import { AppText } from "@/components/ui";
import { theme } from "@/theme/theme";

type SpotRef = { plantId: string; number: number; name: string; locationId: string; latitude: number; longitude: number };

export type FieldCheckHandle = {
  startMove: (plantId: string, spotNumber: number) => void;
  selectSpot: (plantId: string, spotNumber: number) => void;
};

type Step = 1 | 5 | 20;

let rememberedStep: Step = 5;

export const FieldCheckMode = forwardRef<FieldCheckHandle, {
  plants: readonly PlantView[];
  userId: string | null;
  accessToken: string | null;
  fontScale: number;
  safeTop: number;
  mapCenter: { latitude: number; longitude: number } | null;
  mapGesture: boolean;
  onCenter: (latitude: number, longitude: number) => void;
  onMoveChange?: (moving: boolean) => void;
  onOfflineChange?: (offline: boolean) => void;
  refreshAccessToken: () => Promise<string | null>;
  onClose: () => void;
  onRefreshCatalog: () => void;
  checkerName: string;
}>(function FieldCheckMode(props, ref) {
  const [selected, setSelected] = useState<SpotRef | null>(null);
  const [moving, setMoving] = useState(false);
  const [draft, setDraft] = useState<{ latitude: number; longitude: number } | null>(null);
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [source, setSource] = useState<"drag" | "arrows" | "gps">("drag");
  const [step, setStep] = useState<Step>(rememberedStep);
  const [phase, setPhase] = useState<"edit" | "saving" | "error">("edit");
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [askLarge, setAskLarge] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  const [toast, setToast] = useState<{ spot: number; at: number; requestId: string } | null>(null);
  const [screenReader, setScreenReader] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [queue, setQueue] = useState<FieldQueueItem[]>([]);
  const [checks, setChecks] = useState<Record<string, { at: string; by: string }>>({});
  const [gpsLine, setGpsLine] = useState<string | null>(null);
  const [gpsWeak, setGpsWeak] = useState(false);
  const [online, setOnline] = useState(true);
  const [showHint, setShowHint] = useState(false);
  const saveStarted = useRef<number | null>(null);
  const saveToken = useRef(0);

  useEffect(() => {
    AsyncStorage.getItem(FIELD_QUEUE_KEY).then((text) => {
      if (!text) return;
      try {
        const parsed = JSON.parse(text) as FieldQueueItem[];
        if (Array.isArray(parsed)) setQueue(parsed);
      } catch {
        // A broken queue is ignored. The catalog is unchanged.
      }
    }).catch(() => undefined);
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    Network.getNetworkStateAsync().then((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }).catch(() => undefined);
    const net = Network.addNetworkStateListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    AsyncStorage.getItem(HOLD_HINT_KEY).then((text) => {
      const count = Number(text);
      const visits = Number.isFinite(count) && count > 0 ? count : 0;
      setShowHint(holdHintVisible(visits));
      AsyncStorage.setItem(HOLD_HINT_KEY, String(nextHoldHintCount(visits))).catch(() => undefined);
    }).catch(() => undefined);
    return () => {
      sub.remove();
      net.remove();
    };
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(FIELD_QUEUE_KEY, JSON.stringify(queue)).catch(() => undefined);
  }, [queue]);

  useEffect(() => {
    if (!toast) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [toast]);

  function spotFrom(plantId: string, number: number): SpotRef | null {
    const plant = props.plants.find((item) => item.id === plantId);
    if (!plant) return null;
    const spot = visibleSpots(plant.locations)[number - 1];
    if (!spot?.id) return null;
    return {
      plantId,
      number,
      name: plant.commonName,
      locationId: spot.id,
      latitude: spot.latitude,
      longitude: spot.longitude,
    };
  }

  function beginMove(spot: SpotRef, at: { latitude: number; longitude: number }, nextSource: "drag" | "arrows" | "gps", note: string | null, weak: boolean) {
    setSelected(spot);
    setOrigin({ latitude: spot.latitude, longitude: spot.longitude });
    setDraft(at);
    setSource(nextSource);
    setMoving(true);
    setPhase("edit");
    setError("");
    setErrorCode("");
    setGpsLine(note);
    setGpsWeak(weak);
    props.onCenter(at.latitude, at.longitude);
    AccessibilityInfo.announceForAccessibility(moveModeAnnouncement(spot.name, spot.number));
  }

  useImperativeHandle(ref, () => ({
    startMove(plantId: string, spotNumber: number) {
      const spot = spotFrom(plantId, spotNumber);
      if (!spot) return;
      beginMove(spot, { latitude: spot.latitude, longitude: spot.longitude }, "drag", null, false);
    },
    selectSpot(plantId: string, spotNumber: number) {
      const spot = spotFrom(plantId, spotNumber);
      if (!spot || moving) return;
      setSelected(spot);
    },
  }));

  useEffect(() => {
    props.onMoveChange?.(moving);
  }, [moving, props.onMoveChange]);

  useEffect(() => {
    props.onOfflineChange?.(!online);
  }, [online, props.onOfflineChange]);

  const pulledCenter = useRef("");
  useEffect(() => {
    if (!moving || !draft || !props.mapCenter) return;
    const next = moveDraftAfterMapMove({
      draft,
      reported: props.mapCenter,
      gesture: props.mapGesture,
      followMap: phase !== "saving",
    });
    if (next.draft.latitude !== draft.latitude || next.draft.longitude !== draft.longitude) setDraft(next.draft);
    const key = `${props.mapCenter.latitude},${props.mapCenter.longitude}`;
    if (next.recenter && pulledCenter.current !== key) {
      pulledCenter.current = key;
      props.onCenter(draft.latitude, draft.longitude);
    }
  }, [draft, moving, phase, props.mapCenter, props.mapGesture, props.onCenter]);

  const mine = props.userId ? queueForUser(queue, props.userId) : [];
  const moved = origin && draft ? wholeMeters(movedMeters(origin, draft)) : 0;
  const toastOpen = toast ? undoToastVisible({ shownAt: toast.at, now, screenReader, dismissed: false }) : false;

  function chooseStep(next: Step) {
    rememberedStep = next;
    setStep(next);
  }

  function nudge(direction: ArrowDirection) {
    if (!draft || phase === "saving") return;
    const next = nudgeCoordinate(draft, direction, step);
    setSource("arrows");
    setDraft(next);
    props.onCenter(next.latitude, next.longitude);
  }

  async function applyCurrentLocation() {
    if (!selected) return;
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      setGpsLine("GPS accuracy unknown");
      setGpsWeak(true);
      return;
    }
    const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const fix = {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
      accuracy: typeof current.coords.accuracy === "number" ? current.coords.accuracy : null,
    };
    const copy = gpsAccuracyCopy(fix.accuracy);
    beginMove(selected, { latitude: fix.latitude, longitude: fix.longitude }, "gps", copy.line, copy.weak);
  }

  function persist(next: FieldQueueItem[]) {
    setQueue(next);
  }

  async function send(item: FieldQueueItem, allowFar: boolean, token: string) {
    const env = readCatalogEnv({
      EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    });
    if (!env.supabaseUrl || !env.anonKey || !token) return { ok: false as const, code: "could_not_save" };
    const name = item.kind === "confirm" ? "admin_confirm_spot" : item.kind === "undo" ? "admin_undo_spot" : "admin_move_spot";
    const body = item.kind === "undo"
      ? { location_id: item.spotId, request_id: item.requestId, undo_of: item.undoOf }
      : item.kind === "confirm"
        ? { location_id: item.spotId, base_lat: item.baseLat, base_lon: item.baseLon, request_id: item.requestId }
        : {
            location_id: item.spotId,
            lat: item.lat,
            lon: item.lon,
            base_lat: item.baseLat,
            base_lon: item.baseLon,
            request_id: item.requestId,
            source: item.source,
            allow_far: allowFar,
          };
    return callAdminRpc({
      origin: env.supabaseUrl,
      anonKey: env.anonKey,
      accessToken: token,
      name,
      body,
    });
  }

  async function save(allowFar: boolean) {
    if (!selected || !origin || !draft || !props.userId || moved === 0) return;
    if (!allowFar && needsLargeMoveConfirm(movedMeters(origin, draft))) {
      setAskLarge(true);
      return;
    }
    const item: FieldQueueItem = {
      requestId: newRequestId(),
      userId: props.userId,
      spotId: selected.locationId,
      kind: "move",
      baseLat: origin.latitude,
      baseLon: origin.longitude,
      lat: draft.latitude,
      lon: draft.longitude,
      source,
      allowFar,
      undoOf: null,
      status: "pending",
      updatedAt: Date.now(),
    };
    const next = enqueueFieldEdit(queue, item);
    persist(next);
    if (!online) {
      setMoving(false);
      setPhase("edit");
      setError("");
      return;
    }
    const token = freshSaveToken(await props.refreshAccessToken(), props.accessToken);
    if (!token) {
      setPhase("error");
      setErrorCode("could_not_save");
      setError(adminErrorCopy("could_not_save"));
      return;
    }
    setPhase("saving");
    const started = Date.now();
    saveStarted.current = started;
    const generation = saveToken.current + 1;
    saveToken.current = generation;
    const timer = setTimeout(() => {
      if (saveToken.current !== generation) return;
      if (saveTimedOut(started, Date.now())) {
        setPhase("error");
        setErrorCode("could_not_save");
        setError(adminErrorCopy("could_not_save"));
      }
    }, 15_000);
    const result = await send(item, allowFar, token);
    clearTimeout(timer);
    if (saveToken.current !== generation) return;
    if (!result.ok && result.code === "request_mismatch") {
      const replay = await send(item, allowFar, freshSaveToken(await props.refreshAccessToken(), token) ?? token);
      if (replay.ok) {
        finishSave(item, next);
        return;
      }
    }
    if (!result.ok) {
      setPhase("error");
      setErrorCode(result.code);
      setError(adminErrorCopy(result.code));
      persist(next.map((entry) => entry.requestId === item.requestId ? { ...entry, status: "failed" } : entry));
      return;
    }
    finishSave(item, next.filter((entry) => entry.requestId !== item.requestId));
  }

  function finishSave(item: FieldQueueItem, next: FieldQueueItem[]) {
    persist(next);
    setMoving(false);
    setPhase("edit");
    if (selected) {
      setChecks((current) => ({ ...current, [selected.locationId]: { at: new Date().toISOString(), by: props.checkerName } }));
    }
    setToast({ spot: selected?.number ?? 0, at: Date.now(), requestId: item.requestId });
    props.onRefreshCatalog();
    AccessibilityInfo.announceForAccessibility(`Spot ${selected?.number ?? ""} moved ${moved} meters. Undo available.`);
  }

  function tryAgain() {
    if (!draft || !selected) return;
    const failed = mine.find((item) => item.spotId === selected.locationId && item.status === "failed");
    if (!failed) {
      void save(false);
      return;
    }
    const retried = retryFieldEdit(failed, {
      lat: draft.latitude,
      lon: draft.longitude,
      now: Date.now(),
      nextRequestId: newRequestId(),
    });
    persist(enqueueFieldEdit(queue, retried));
    setPhase("edit");
    void save(retried.allowFar);
  }

  function cancelMove() {
    setMoving(false);
    setPhase("edit");
    setDraft(null);
    if (origin) props.onCenter(origin.latitude, origin.longitude);
  }

  function requestClose() {
    if (moving && moved > 0) {
      setAskLeave(true);
      return;
    }
    const waiting = mine.length;
    if (waiting > 0) {
      AccessibilityInfo.announceForAccessibility(
        `${waiting} ${waiting === 1 ? "change is" : "changes are"} waiting to save. They'll save automatically when you're online.`,
      );
    }
    props.onClose();
  }

  const pins = props.plants.flatMap((plant) =>
    visibleSpots(plant.locations).map((spot, index) => ({
      plantId: plant.id,
      number: index + 1,
      name: plant.commonName,
      locationId: spot.id ?? "",
    })),
  );
  const checked = pins.filter((pin) =>
    checkedSpotToday({ checkedAt: checks[pin.locationId]?.at ?? null, now: new Date(now), saved: true }),
  ).length;

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View>
      <StatusBar style="light" />
      <View style={{ paddingTop: props.safeTop }}>
        <View style={styles.bar}>
          <AppText kind="button" color={theme.colors.onColor} maxFontSizeMultiplier={1.5} style={styles.barTitle} accessibilityRole="header">
            FIELD CHECK MODE
          </AppText>
          {moving ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Done" onPress={requestClose} style={styles.done}>
              <AppText kind="button" color={theme.colors.sky} maxFontSizeMultiplier={1.5}>Done</AppText>
            </Pressable>
          )}
        </View>
      </View>
      {!online ? (
        <View style={styles.offline}>
          <AppText maxFontSizeMultiplier={1.5}>{"You're offline. Changes will save when you're back online."}</AppText>
        </View>
      ) : null}
      </View>
      {moving && draft && origin ? (
        <ScrollView style={styles.panelScroll} contentContainerStyle={styles.panel}>
          <AppText maxFontSizeMultiplier={1.5}>{moveInstruction(props.fontScale)}</AppText>
          <AppText maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite">{`Moved ${moved} m`}</AppText>
          {gpsLine ? <AppText>{gpsLine}</AppText> : null}
          {gpsWeak ? <AppText>GPS is weak here. Check the pin before saving.</AppText> : null}
          <View style={styles.pad}>
            {(["up", "left", "right", "down"] as const).map((control) => {
              const direction = arrowDirectionFor(control);
              return (
                <Pressable
                  key={control}
                  accessibilityRole="button"
                  accessibilityLabel={arrowAccessibilityLabel(direction, step)}
                  disabled={phase === "saving"}
                  onPress={() => nudge(direction)}
                  onPressIn={() => {
                    const timer = setInterval(() => nudge(direction), HOLD_REPEAT_MS);
                    holdTimers.set(control, timer);
                  }}
                  onPressOut={() => {
                    const timer = holdTimers.get(control);
                    if (timer) clearInterval(timer);
                    holdTimers.delete(control);
                  }}
                  style={[styles.arrow, styles.arrowCell]}
                >
                  <AppText kind="button" maxFontSizeMultiplier={1.5} numberOfLines={1} color={theme.colors.onColor}>{control === "up" ? "Up" : control === "down" ? "Down" : control === "left" ? "Left" : "Right"}</AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.steps}>
            {([1, 5, 20] as const).map((size) => (
              <Pressable
                key={size}
                accessibilityRole="button"
                accessibilityLabel={stepAccessibilityLabel(size, step === size)}
                accessibilityState={{ selected: step === size }}
                onPress={() => chooseStep(size)}
                style={[styles.step, step === size && styles.stepOn]}
              >
                <AppText kind="button" color={step === size ? theme.colors.onColor : theme.colors.ink}>{`${size} m`}</AppText>
              </Pressable>
            ))}
          </View>
          {phase === "error" ? (
            <View accessibilityRole="alert" style={styles.error}>
              <AppText>{error}</AppText>
            </View>
          ) : null}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel move" onPress={cancelMove} style={styles.cancel}>
              <AppText kind="button">Cancel</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={phase === "error" ? "Try again" : phase === "saving" ? "Saving" : "Save"}
              disabled={phase === "saving" || moved === 0}
              onPress={() => (phase === "error" ? tryAgain() : void save(false))}
              style={[styles.save, phase === "error" && styles.tryAgain]}
            >
              <AppText kind="button" color={theme.colors.onColor}>{phase === "saving" ? "Saving…" : phase === "error" ? (errorCode === "not_admin" ? "Sign in" : "Try again") : "Save"}</AppText>
            </Pressable>
          </View>
        </ScrollView>
      ) : (
        <View style={styles.idle}>
          <AppText maxFontSizeMultiplier={1.5}>Tap a pin to check it or move it.</AppText>
          {showHint ? <AppText maxFontSizeMultiplier={1.5}>{HOLD_HINT}</AppText> : null}
          <AppText maxFontSizeMultiplier={1.5} numberOfLines={2}>{`Checked today: ${checked} of ${pins.length} spots`}</AppText>
          {selected ? (
            <View style={styles.sheet}>
              <AppText kind="title3">{`${selected.name} · Spot ${selected.number}`}</AppText>
              <AppText>{lastCheckedLine(checks[selected.locationId]?.at ?? null, checks[selected.locationId]?.by ?? null)}</AppText>
              {mine.some((item) => item.spotId === selected.locationId) ? <AppText>Waiting to save (offline)</AppText> : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Position confirmed" onPress={() => void confirmSpot()} style={styles.save}>
                <AppText kind="button" color={theme.colors.onColor}>Position confirmed</AppText>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Move pin" onPress={() => beginMove(selected, selected, "drag", null, false)} style={styles.arrow}>
                <AppText kind="button" color={theme.colors.onColor}>Move pin</AppText>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={() => void applyCurrentLocation()} style={styles.cancel}>
                <AppText kind="button" color={theme.colors.sky}>Use my current location</AppText>
              </Pressable>
              {toast && toast.spot === selected.number ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Undo last move" onPress={() => void undoLast()} style={styles.cancel}>
                  <AppText kind="button">Undo last move</AppText>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSelected(null)} style={styles.cancel}>
                <AppText kind="button">Close</AppText>
              </Pressable>
            </View>
          ) : null}
        </View>
      )}
      <View style={styles.srOnly} accessibilityElementsHidden={false}>
        {pins.map((pin) => {
          const access = pinMoveAccessibility(pin.name, pin.number);
          return (
            <Pressable
              key={`${pin.plantId}-${pin.number}`}
              accessibilityRole="button"
              accessibilityLabel={access.accessibilityLabel}
              accessibilityHint={access.accessibilityHint}
              accessibilityActions={access.accessibilityActions.map((action) => ({ name: action.name, label: action.label }))}
              onAccessibilityAction={(event) => {
                const spot = spotFrom(pin.plantId, pin.number);
                if (!spot) return;
                if (event.nativeEvent.actionName === "move") beginMove(spot, spot, "drag", null, false);
                if (event.nativeEvent.actionName === "confirm") {
                  setSelected(spot);
                  void confirmSpot(spot);
                }
              }}
              onLongPress={() => {
                const spot = spotFrom(pin.plantId, pin.number);
                if (spot) beginMove(spot, spot, "drag", null, false);
              }}
              onPress={() => {
                const spot = spotFrom(pin.plantId, pin.number);
                if (spot) setSelected(spot);
              }}
            />
          );
        })}
      </View>
      {toastOpen && toast ? (
        <View style={styles.toast}>
          <AppText color={theme.colors.onColor}>{`Spot ${toast.spot} moved.`}</AppText>
          <AppText color={theme.colors.onColor}>Undo for 10 sec</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="Undo" onPress={() => void undoLast()} style={styles.done}>
            <AppText kind="button">Undo</AppText>
          </Pressable>
        </View>
      ) : null}
      <Modal visible={askLarge} transparent animationType="fade" onRequestClose={() => setAskLarge(false)}>
        <View style={styles.modal}>
          <View style={styles.dialog}>
            <AppText kind="title3">Big move</AppText>
            <AppText>{`This moves Spot ${selected?.number ?? ""} about ${moved} m. That is farther than usual. Save anyway?`}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => setAskLarge(false)} style={styles.arrow}>
              <AppText kind="button" color={theme.colors.onColor}>Go back</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Save move" onPress={() => { setAskLarge(false); void save(true); }} style={styles.cancel}>
              <AppText kind="button" color={theme.colors.terracotta}>Save move</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={askLeave} transparent animationType="fade" onRequestClose={() => setAskLeave(false)}>
        <View style={styles.modal}>
          <View style={styles.dialog}>
            <AppText kind="title3">Leave without saving the move?</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Keep editing" onPress={() => setAskLeave(false)} style={styles.arrow}>
              <AppText kind="button" color={theme.colors.onColor}>Keep editing</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Discard" onPress={() => { setAskLeave(false); setMoving(false); props.onClose(); }} style={styles.cancel}>
              <AppText kind="button">Discard</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );

  async function confirmSpot(spot?: SpotRef) {
    const target = spot ?? selected;
    if (!target || !props.userId) return;
    const item: FieldQueueItem = {
      requestId: newRequestId(),
      userId: props.userId,
      spotId: target.locationId,
      kind: "confirm",
      baseLat: target.latitude,
      baseLon: target.longitude,
      lat: target.latitude,
      lon: target.longitude,
      source: null,
      allowFar: false,
      undoOf: null,
      status: "pending",
      updatedAt: Date.now(),
    };
    if (!online) {
      persist(enqueueFieldEdit(queue, item));
      return;
    }
    const tokenNow = freshSaveToken(await props.refreshAccessToken(), props.accessToken);
    if (!tokenNow) return;
    const result = await send(item, false, tokenNow);
    if (!result.ok) return;
    setChecks((current) => ({ ...current, [target.locationId]: { at: new Date().toISOString(), by: props.checkerName } }));
    AccessibilityInfo.announceForAccessibility(`Spot ${target.number} confirmed`);
    props.onRefreshCatalog();
  }

  async function undoLast() {
    if (!selected || !props.userId) return;
    const pending = mine.find((item) => item.spotId === selected.locationId && item.status !== "saving");
    if (pending && pending.status !== "failed") {
      persist(undoQueuedEdit(queue, { userId: props.userId, spotId: selected.locationId }));
      AccessibilityInfo.announceForAccessibility(`Move undone. Spot ${selected.number} is back where it was.`);
      setToast(null);
      return;
    }
    if (!toast) return;
    const item: FieldQueueItem = {
      requestId: newRequestId(),
      userId: props.userId,
      spotId: selected.locationId,
      kind: "undo",
      baseLat: selected.latitude,
      baseLon: selected.longitude,
      lat: selected.latitude,
      lon: selected.longitude,
      source: null,
      allowFar: false,
      undoOf: toast.requestId,
      status: "pending",
      updatedAt: Date.now(),
    };
    const undoToken = freshSaveToken(await props.refreshAccessToken(), props.accessToken);
    const result = online && undoToken ? await send(item, false, undoToken) : { ok: false as const, code: "could_not_save" };
    if (!online) persist(enqueueFieldEdit(queue, item));
    if (result.ok) {
      setToast(null);
      props.onRefreshCatalog();
      AccessibilityInfo.announceForAccessibility(`Move undone. Spot ${selected.number} is back where it was.`);
    }
  }
});

const holdTimers = new Map<string, ReturnType<typeof setInterval>>();

function newRequestId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef?.randomUUID) return cryptoRef.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const styles = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFill, justifyContent: "space-between" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.sm,
    backgroundColor: theme.colors.sky,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    borderBottomWidth: 4,
    borderColor: theme.colors.sky,
  },
  barTitle: {
    flexGrow: 1,
    flexShrink: 1,
  },
  done: {
    flexShrink: 0,
    minHeight: 56,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  offline: {
    backgroundColor: theme.colors.sandDeep,
    padding: theme.space.md,
    borderBottomWidth: 2,
    borderColor: theme.colors.ink,
  },
  panel: {
    backgroundColor: theme.colors.sand,
    borderTopWidth: 2,
    borderColor: theme.colors.ink,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  idle: {
    backgroundColor: theme.colors.sand,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  sheet: { gap: theme.space.sm },
  panelScroll: { maxHeight: "46%", flexGrow: 0 },
  pad: { flexDirection: "row", flexWrap: "nowrap", gap: theme.space.sm },
  arrowCell: { flex: 1, minWidth: 0 },
  arrow: {
    minWidth: 64,
    minHeight: 64,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sky,
    alignItems: "center",
    justifyContent: "center",
  },
  steps: { flexDirection: "row", gap: theme.space.sm },
  step: {
    minHeight: 56,
    minWidth: 64,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
  stepOn: { backgroundColor: theme.colors.ink },
  actions: { flexDirection: "row", gap: theme.space.sm },
  cancel: {
    flex: 1,
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
  save: {
    flex: 1,
    minHeight: 56,
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.saguaro,
  },
  tryAgain: { backgroundColor: theme.colors.terracotta },
  error: {
    borderWidth: 4,
    borderColor: theme.colors.terracotta,
    backgroundColor: theme.colors.surface,
    padding: theme.space.md,
  },
  toast: {
    position: "absolute",
    left: theme.space.md,
    right: theme.space.md,
    bottom: 120,
    backgroundColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  modal: { flex: 1, backgroundColor: "rgba(31,26,23,0.45)", justifyContent: "center", padding: theme.space.lg },
  dialog: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, padding: theme.space.lg, gap: theme.space.md },
  srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden" },
});
