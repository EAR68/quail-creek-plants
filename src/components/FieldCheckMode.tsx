import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as Network from "expo-network";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { AccessibilityInfo, AppState, BackHandler, Modal, Pressable, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions } from "react-native";

import {
  CONFIRM_SPOT_QUESTION,
  MOVE_ZOOM,
  scaleBar,
  HOLD_HINT,
  HOLD_REPEAT_MS,
  arrowAccessibilityLabel,
  arrowDirectionFor,
  checkedSpotToday,
  bigMoveCopy,
  fieldCheckLeave,
  freshSaveToken,
  moveDraftAfterMapMove,
  newRequestId,
  queuedSaveToast,
  savedMoveToast,
  showWasHereMarker,
  spotWaitingToSave,
  waitingRowCopy,
  gpsAccuracyCopy,
  lastCheckedLine,
  moveInstruction,
  moveModeAnnouncement,
  movedMeters,
  needsLargeMoveConfirm,
  nudgeCoordinate,
  pinMoveAccessibility,
  saveTimedOut,
  stepAccessibilityLabel,
  moveArrowLayout,
  moveStripMinHeight,
  cueScrollTarget,
  fieldCardMaxHeight,
  scaleAtLeast,
  stepChipLabel,
  undoToastVisible,
  WAS_HERE_KEY,
  WAS_HERE_MAX_SCALE,
  moveStatusLabel,
  wasHereLabelBox,
  wasHereOffset,
  wholeMeters,
  type ArrowDirection,
} from "@/data/fieldCheck";
import { visibleSpots } from "@/data/plantSpots";
import type { PlantView } from "@/data/types";
import { adminErrorCopy, undoErrorCopy } from "@/services/adminRpc";
import { SAVE_BUDGET_MS, saveDeadline, timeLeft } from "@/services/saveBudget";
import { fetchSpotChecks, mergeSpotChecks } from "@/services/spotChecks";
import { baseFor, readSpotBases, recordBase, serverPosition, type SpotBases, writeSpotBases } from "@/services/spotBases";
import {
  FIELD_QUEUE_KEY,
  enqueueFieldEdit,
  pendingFieldEdits,
  queueForUser,
  retryFieldEdit,
  undoQueuedEdit,
  type FieldQueueItem,
} from "@/services/fieldQueue";
import { AddPlantPhotos, AddPlantPicker, AddPlantPinExtras, TooFarBox } from "@/components/AddPlantHere";
import {
  duplicateDialogBody,
  duplicateFromServer,
  parseOwnYardSpots,
  yardSpotChip,
  RECENT_PLANTS_KEY,
  TOO_FAR_BODY,
  TOO_FAR_TITLE,
  addLocationQueue,
  addedLocationSave,
  addedToast,
  beyondCommunity,
  duplicateCardCopy,
  duplicatePlaceLabel,
  fieldLocationId,
  PHOTO_MAX,
  fieldPhotoCount,
  fieldPhotoSlotCopy,
  remainingFieldPhotoSlots,
  findDuplicate,
  photoCaption,
  photosWithinCap,
  queuedFieldPhotoCount,
  planUndoAdded,
  queuedAddsForPlant,
  recentPlantIds,
  rememberRecentPlant,
  retargetPhotos,
  type DuplicateHit,
} from "@/data/addPlantHere";
import { deleteStoredPhoto, pickFieldPhotos, recoverPendingFieldPhoto } from "@/services/fieldPhotoCapture";
import { CLUBHOUSE } from "@/data/plantSpots";
import { callAdminRpc } from "@/services/adminRpc";
import { readCatalogEnv } from "@/services/remoteCatalog";
import { applyFlush, flushPending, requeueStaleSaving, saveFailureKind, sendFieldEdit, setFieldCheckOpen, withFlushLock } from "@/services/fieldQueueFlush";
import { WifiOffIcon } from "@/components/WifiOffIcon";
import { AppText } from "@/components/ui";
import { theme } from "@/theme/theme";

type SpotRef = { plantId: string; number: number; name: string; locationId: string; latitude: number; longitude: number };

export type FieldCheckHandle = {
  startMove: (plantId: string, spotNumber: number) => void;
  selectSpot: (plantId: string, spotNumber: number) => void;
  /** Pins that overlap even at max zoom: list them so one can be picked (VC49-01). */
  showGroup: (spots: readonly { plantId: string; number: number }[]) => void;
};

type Step = 1 | 5 | 20;

let rememberedStep: Step = 5;

/** Diameter of the 'Was here' ring (VC53 item 7). */
const WAS_HERE_RING = 20;

/** How long a save waits for a fresh token before using the current one. */
const REFRESH_WAIT_MS = 5_000;

export const FieldCheckMode = forwardRef<FieldCheckHandle, {
  plants: readonly PlantView[];
  userId: string | null;
  accessToken: string | null;
  fontScale: number;
  safeTop: number;
  mapCenter: { latitude: number; longitude: number } | null;
  mapGesture: boolean;
  /** Current map zoom, from the page. The scale bar follows it. */
  mapZoom?: number | null;
  /** Height of the map's "Part of the map didn't load" banner, 0 when hidden. It gets its own space above the strip (VC48-04). */
  tileBanner?: number;
  /** Tiles are missing (a hang). Offline, the one banner says so too (VC51-04). */
  tilesMissing?: boolean;
  onCenter: (latitude: number, longitude: number) => void;
  onMoveChange?: (moving: boolean) => void;
  /** The spot being moved, so the map draws its pin as a 40% ghost (VC54 a). */
  onMovingSpot?: (spot: { plantId: string; number: number } | null) => void;
  /** The map's zoom column, in screen dp: the 'Was here' label keeps off it (VC53-02). */
  zoomBox?: { left: number; top: number; width: number; height: number };
  onPanelHeight?: (height: number) => void;
  onCoverHeight?: (height: number) => void;
  /** A spot card is open (VC53 item 1): the map lays its buttons out for it. */
  onCardOpen?: (open: boolean) => void;
  /** Bottom safe-area inset: the gesture bar sits over the card's bottom (VC53 item 1). */
  safeBottom?: number;
  onTopHeight?: (height: number) => void;
  /** Bottom of the Field check bar (status bar inset included), for the tile banner (VC54-06). */
  onBarBottom?: (bottom: number) => void;
  onCheckedToday?: (locationIds: readonly string[]) => void;
  onQueued?: (items: readonly { spotId: string; latitude: number; longitude: number }[]) => void;
  /** Pins created in this visit, including a pending yard the catalog does not show yet. */
  onAddedPins?: (items: readonly { plantId: string; number: number; name: string; locationId: string; latitude: number; longitude: number; pending: boolean; waiting: boolean; chip?: string }[]) => void;
  /** Web harness only: open the add-pin step without GPS. */
  previewAdd?: { privateYard: boolean; ownerOk: boolean; tooFar: boolean };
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
  const [askLeave, setAskLeave] = useState<"move" | "queue" | "add" | null>(null);
  const [toast, setToast] = useState<{ spot: number; at: number; requestId: string; queued?: boolean; message?: string; locationId?: string } | null>(null);
  const [screenReader, setScreenReader] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [queue, setQueue] = useState<FieldQueueItem[]>([]);
  const [queueLoaded, setQueueLoaded] = useState(false);
  const [netKnown, setNetKnown] = useState(false);
  const [askConfirm, setAskConfirm] = useState<SpotRef | null>(null);
  const [confirmSaving, setConfirmSaving] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; retry: () => void } | null>(null);
  const [bases, setBases] = useState<SpotBases>({});
  const [group, setGroup] = useState<SpotRef[]>([]);
  const basesLoaded = useRef(false);
  const screen = useWindowDimensions();
  const [topChrome, setTopChrome] = useState(0);
  const [panelFit, setPanelFit] = useState({ view: 0, content: 0, y: 0 });
  /** Where the step sizes sit in the move panel's scroll content (VC53 item 4). */
  const [stepBox, setStepBox] = useState({ y: 0, height: 0 });
  /** The move strip on screen, to put the zoom column in strip coordinates (VC53-02). */
  const [stripBox, setStripBox] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const moveScrollRef = useRef<ScrollView>(null);
  const safeBottom = Math.max(0, Math.round(props.safeBottom ?? 0));
  const [checks, setChecks] = useState<Record<string, { at: string; by: string }>>({});
  const [checksTick, setChecksTick] = useState(0);
  const [gpsLine, setGpsLine] = useState<string | null>(null);
  const [gpsWeak, setGpsWeak] = useState(false);
  const [online, setOnline] = useState(true);
  const [addFlow, setAddFlow] = useState<{
    step: "pick" | "pin" | "photos";
    plantId: string | null;
    plantName: string;
    requestId: string;
    privateYard: boolean;
    ownerOk: boolean;
    photos: { photoId: string; localPath: string; caption: string }[];
    accuracyM: number | null;
    finding: boolean;
    query: string;
    showAll: boolean;
    saving: boolean;
    denied: boolean;
    allowNearby: boolean;
  } | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [sessionSpots, setSessionSpots] = useState<SpotRef[]>([]);
  const [addedVisit, setAddedVisit] = useState<Record<string, { name: string; photos: number; pending: boolean; chip?: string }>>({});
  const [askDuplicate, setAskDuplicate] = useState<(DuplicateHit & { plant: string }) | null>(null);
  const gpsFix = useRef<{ latitude: number; longitude: number; accuracy: number | null } | null>(null);
  const addStep = useRef(addFlow?.step ?? null);
  addStep.current = addFlow?.step ?? null;
  /** The move-mode map strip: 40% of the screen when the controls still fit, never under 30%; 35% with the bar at 1.5x up (VC50-07, VC53 item 3); 35% offline (VC54 b). */
  const moveStripMin = moveStripMinHeight({ screenHeight: screen.height, topChrome, fontScale: props.fontScale, safeBottom, offline: !online });
  const [waiting, setWaiting] = useState(false);
  const panelSeen = useRef(0);
  const wasOffline = useRef(false);
  const saveStarted = useRef<number | null>(null);
  const saveToken = useRef(0);

  useEffect(() => {
    setFieldCheckOpen(true);
    AsyncStorage.getItem(FIELD_QUEUE_KEY).then((text) => {
      if (!text) return;
      try {
        const parsed = JSON.parse(text) as FieldQueueItem[];
        if (Array.isArray(parsed)) setQueue(requeueStaleSaving(parsed));
      } catch {
        // A broken queue is ignored. The catalog is unchanged.
      }
    }).catch(() => undefined).finally(() => setQueueLoaded(true));
    readSpotBases().then((stored) => setBases((current) => ({ ...stored, ...current }))).catch(() => undefined).finally(() => {
      basesLoaded.current = true;
    });
    AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setScreenReader);
    Network.getNetworkStateAsync().then((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    }).catch(() => undefined).finally(() => setNetKnown(true));
    const net = Network.addNetworkStateListener((state) => {
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    return () => {
      sub.remove();
      net.remove();
      setFieldCheckOpen(false);
    };
  }, []);

  useEffect(() => {
    if (!queueLoaded) return;
    AsyncStorage.setItem(FIELD_QUEUE_KEY, JSON.stringify(queue)).catch(() => undefined);
  }, [queue, queueLoaded]);

  useEffect(() => {
    if (!basesLoaded.current) return;
    void writeSpotBases(bases);
  }, [bases]);

  function catalogSpot(spotId: string): { latitude: number; longitude: number } | null {
    for (const plant of props.plants) {
      const spot = visibleSpots(plant.locations).find((entry) => entry.id === spotId);
      if (spot) return { latitude: spot.latitude, longitude: spot.longitude };
    }
    return null;
  }

  /** Keep the server's answer as this spot's base until the catalog moves it (VC49-03). */
  function rememberServer(spotId: string, data: unknown) {
    // Any answer from the server can change the spot's check (an undo too): read it again (VC50-06).
    setChecksTick((tick) => tick + 1);
    const position = serverPosition(data);
    if (!position) return;
    setBases((current) => recordBase(current, spotId, data, catalogSpot(spotId)));
    setSelected((current) => current && current.locationId === spotId ? { ...current, latitude: position.latitude, longitude: position.longitude } : current);
  }

  useEffect(() => {
    if (!toast) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [toast]);

  function spotFrom(plantId: string, number: number): SpotRef | null {
    const session = sessionSpots.find((spot) => spot.plantId === plantId && spot.number === number);
    if (session) return session;
    const plant = props.plants.find((item) => item.id === plantId);
    if (!plant) return null;
    const spot = visibleSpots(plant.locations)[number - 1];
    if (!spot?.id) return null;
    const base = baseFor(bases, spot.id, { latitude: spot.latitude, longitude: spot.longitude });
    return {
      plantId,
      number,
      name: plant.commonName,
      locationId: spot.id,
      latitude: base.latitude,
      longitude: base.longitude,
    };
  }

  function spotNumber(spotId: string): number | null {
    for (const plant of props.plants) {
      const index = visibleSpots(plant.locations).findIndex((spot) => spot.id === spotId);
      if (index >= 0) return index + 1;
    }
    return null;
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
    setWaiting(false);
    panelSeen.current = 0;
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
      setGroup([]);
      setSelected(spot);
    },
    showGroup(spots) {
      if (moving) return;
      const found = spots
        .map((entry) => spotFrom(entry.plantId, entry.number))
        .filter((entry): entry is SpotRef => Boolean(entry));
      if (found.length === 1) {
        setGroup([]);
        setSelected(found[0]!);
        return;
      }
      if (!found.length) return;
      setSelected(null);
      setGroup(found);
      AccessibilityInfo.announceForAccessibility(`${found.length} spots here. Pick one.`);
    },
  }));

  // The map screen passes fresh inline callbacks on every render. Effects call
  // the latest one through this ref and only when their data changes, so a
  // parent re-render can't feed back into another report (VC50-02 render loop).
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    latest.current.onMoveChange?.(moving);
  }, [moving]);

  useEffect(() => {
    latest.current.onOfflineChange?.(!online);
  }, [online]);

  const checkedIds = Object.keys(checks)
    .filter((id) => checkedSpotToday({ checkedAt: checks[id]?.at ?? null, now: new Date(now), saved: true }))
    .sort();
  const checkedKey = checkedIds.join("|");
  useEffect(() => {
    latest.current.onCheckedToday?.(checkedKey ? checkedKey.split("|") : []);
  }, [checkedKey]);

  // The check badges and "Last checked" come from the server, not only from
  // this visit (VC50-06). Read on open, on reconnect, and after each save.
  const spotIdsKey = props.plants
    .flatMap((plant) => visibleSpots(plant.locations).map((spot) => spot.id ?? ""))
    .filter(Boolean)
    .join("|");
  useEffect(() => {
    if (!online || !props.accessToken || !spotIdsKey) return;
    let cancelled = false;
    void fetchSpotChecks(spotIdsKey.split("|"), props.accessToken)
      .then((server) => {
        if (cancelled || !server) return;
        setChecks((current) => mergeSpotChecks(current, server));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [checksTick, online, props.accessToken, spotIdsKey]);

  const pulledCenter = useRef("");
  useEffect(() => {
    if (!moving || !draft || !props.mapCenter) return;
    const next = moveDraftAfterMapMove({
      draft,
      reported: props.mapCenter,
      gesture: props.mapGesture,
      followMap: phase !== "saving",
    });
    if (next.draft.latitude !== draft.latitude || next.draft.longitude !== draft.longitude) {
      setDraft(next.draft);
      if (props.mapGesture && addStep.current === "pin") setSource("drag");
    }
    const key = `${props.mapCenter.latitude},${props.mapCenter.longitude}`;
    if (phase !== "saving" && next.recenter && pulledCenter.current !== key) {
      pulledCenter.current = key;
      latest.current.onCenter(draft.latitude, draft.longitude);
    }
  }, [draft, moving, phase, props.mapCenter, props.mapGesture]);

  const mine = props.userId ? queueForUser(queue, props.userId) : [];
  const queuedPins = mine
    .filter((item) => (item.kind === "move" || item.kind === "confirm" || item.kind === "undo") && (item.status === "pending" || item.status === "saving"))
    .map((item) => ({ spotId: item.spotId, latitude: item.lat, longitude: item.lon }));
  const queuedKey = JSON.stringify(queuedPins);
  useEffect(() => {
    latest.current.onQueued?.(JSON.parse(queuedKey) as typeof queuedPins);
  }, [queuedKey]);
  const addedKey = JSON.stringify(sessionSpots.map((spot) => ({
    plantId: spot.plantId,
    number: spot.number,
    name: spot.name,
    locationId: spot.locationId,
    latitude: spot.latitude,
    longitude: spot.longitude,
    pending: addedVisit[spot.locationId]?.pending === true,
    chip: addedVisit[spot.locationId]?.chip,
    waiting: mine.some((item) => item.kind === "add_location" && item.spotId === spot.locationId && item.status !== "failed"),
  })));
  useEffect(() => {
    latest.current.onAddedPins?.(JSON.parse(addedKey));
  }, [addedKey]);
  useEffect(() => {
    if (!moving && !selected) latest.current.onPanelHeight?.(0);
  }, [moving, selected]);
  const cardOpen = Boolean(selected) && !moving && group.length <= 1;
  useEffect(() => {
    latest.current.onCardOpen?.(cardOpen);
  }, [cardOpen]);
  useEffect(() => () => latest.current.onCardOpen?.(false), []);
  const movingPlant = moving ? selected?.plantId ?? null : null;
  const movingNumber = moving ? selected?.number ?? null : null;
  useEffect(() => {
    latest.current.onMovingSpot?.(movingPlant && movingNumber ? { plantId: movingPlant, number: movingNumber } : null);
  }, [movingPlant, movingNumber]);
  useEffect(() => () => latest.current.onMovingSpot?.(null), []);
  const moved = origin && draft ? wholeMeters(movedMeters(origin, draft)) : 0;
  const mapZoom = props.mapZoom ?? MOVE_ZOOM;
  const bar = scaleBar(draft?.latitude ?? 0, mapZoom);
  const zoomAvoid = props.zoomBox && stripBox.height > 0
    ? [{
        left: props.zoomBox.left - (stripBox.x + stripBox.width / 2),
        top: props.zoomBox.top - (stripBox.y + stripBox.height / 2),
        width: props.zoomBox.width,
        height: props.zoomBox.height,
      }]
    : [];
  const stripBounds = stripBox.height > 0
    ? { left: -stripBox.width / 2, top: -stripBox.height / 2, width: stripBox.width, height: stripBox.height }
    : undefined;
  const wasHereLabel = origin && draft
    ? wasHereLabelBox({
        origin: wasHereOffset(origin, draft, mapZoom),
        pins: moving
          ? props.plants.flatMap((plant) => visibleSpots(plant.locations))
              .filter((spot) => spot.id && spot.id !== selected?.locationId)
              .map((spot) => wasHereOffset({ latitude: spot.latitude, longitude: spot.longitude }, draft, mapZoom))
              .filter((point) => Math.abs(point.x) < 600 && Math.abs(point.y) < 600)
          : [],
        fontScale: props.fontScale,
        avoid: zoomAvoid,
        bounds: stripBounds,
      })
    : null;
  /** The old position, from the strip's center (VC53 item 7). */
  const wasHereRing = origin && draft ? wasHereOffset(origin, draft, mapZoom) : { x: 0, y: 0 };
  // "At the end" from the current sizes, not a flag kept from the last scroll event:
  // Android sends one while the panel is still full height, and the cue and fade
  // then stayed hidden until the first scroll (VC54-01).
  const atEnd = panelFit.y + panelFit.view >= panelFit.content - 8;
  const moreBelow = panelFit.content > panelFit.view + 8 && panelFit.view > 0 && !atEnd;
  // The cue goes once the step sizes are in view (VC53 item 4).
  const stepsInView = stepBox.height > 0 && stepBox.y + stepBox.height <= panelFit.y + panelFit.view + 1;
  const showMoreCue = moreBelow && !stepsInView;
  const footerStacked = scaleAtLeast(props.fontScale, 1.5);
  const placing = addFlow?.step === "pin" && Boolean(draft);
  const addDuplicate = placing && addFlow?.plantId && draft
    ? findDuplicate({
        plantId: addFlow.plantId,
        latitude: draft.latitude,
        longitude: draft.longitude,
        spots: props.plants.flatMap((plant) =>
          visibleSpots(plant.locations)
            .filter((spot) => spot.id)
            .map((spot) => ({
              id: spot.id ?? "",
              plantId: plant.id,
              latitude: spot.latitude,
              longitude: spot.longitude,
              pathName: spot.pathName,
            })),
        ),
        queued: queuedAddsForPlant(mine, addFlow.plantId),
      })
    : null;
  const addTooFar = placing && draft ? beyondCommunity(draft) : false;
  const failedAdd = mine.find((item) => item.kind === "add_location" && item.status === "failed") ?? null;
  const toastOpen = toast ? undoToastVisible({ shownAt: toast.at, now, screenReader, dismissed: false }) : false;

  function chooseStep(next: Step) {
    rememberedStep = next;
    setStep(next);
  }

  function arrowButton(control: "up" | "left" | "right" | "down") {
    const direction = arrowDirectionFor(control);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={arrowAccessibilityLabel(direction, step)}
        disabled={phase === "saving"}
        accessibilityState={{ disabled: phase === "saving" }}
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
        style={[styles.arrow, styles.arrowFill, phase === "saving" && styles.controlOff]}
      >
        <AppText kind="button" maxFontSizeMultiplier={1.5} numberOfLines={1} color={phase === "saving" ? "#544A42" : theme.colors.onColor}>
          {control === "up" ? "Up" : control === "down" ? "Down" : control === "left" ? "Left" : "Right"}
        </AppText>
      </Pressable>
    );
  }

  function nudge(direction: ArrowDirection) {
    if (!draft || phase === "saving") return;
    const next = nudgeCoordinate(draft, direction, step);
    setSource("arrows");
    setWaiting(false);
    setDraft(next);
    props.onCenter(next.latitude, next.longitude);
  }

  async function applyCurrentLocation() {
    if (!selected && addStep.current !== "pin") return;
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
    gpsFix.current = fix;
    if (addStep.current === "pin") {
      setSource("gps");
      setDraft({ latitude: fix.latitude, longitude: fix.longitude });
      setGpsLine(copy.line);
      setGpsWeak(copy.weak);
      setAddFlow((flow) => flow ? { ...flow, accuracyM: fix.accuracy, finding: false } : flow);
      props.onCenter(fix.latitude, fix.longitude);
      return;
    }
    if (selected) beginMove(selected, { latitude: fix.latitude, longitude: fix.longitude }, "gps", copy.line, copy.weak);
  }

  function persist(next: FieldQueueItem[]) {
    setQueue(next);
  }

  function clearCheck(locationId: string) {
    setChecks((current) => {
      if (!current[locationId]) return current;
      const next = { ...current };
      delete next[locationId];
      return next;
    });
  }

  /**
   * A token refresh on a dead network can hang far longer than the save
   * timeout. Give it a few seconds, then use the current token (VC48-02).
   */
  function refreshToken(deadline?: number): Promise<string | null> {
    const wait = deadline === undefined ? REFRESH_WAIT_MS : Math.min(REFRESH_WAIT_MS, timeLeft(deadline));
    return Promise.race([
      props.refreshAccessToken().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), wait)),
    ]);
  }

  /** With a deadline, the request only gets what is left of the tap's 15 s (VC49-06). */
  function send(item: FieldQueueItem, allowFar: boolean, token: string, deadline?: number) {
    return sendFieldEdit(item, allowFar, token, deadline === undefined ? undefined : timeLeft(deadline));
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
      setPhase("edit");
      setError("");
      setMoving(false);
      setToast({ spot: selected.number, at: Date.now(), requestId: item.requestId, queued: true });
      AccessibilityInfo.announceForAccessibility(queuedSaveToast(selected.number));
      return;
    }
    const started = Date.now();
    const deadline = saveDeadline(started);
    setPhase("saving");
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
    }, SAVE_BUDGET_MS);
    const token = freshSaveToken(await refreshToken(deadline), props.accessToken);
    if (saveToken.current !== generation) return;
    if (!token) {
      clearTimeout(timer);
      saveToken.current += 1;
      setPhase("error");
      setErrorCode("could_not_save");
      setError(adminErrorCopy("could_not_save"));
      return;
    }
    const result = await send(item, allowFar, token, deadline);
    if (saveToken.current !== generation) return;
    if (!result.ok && result.code === "request_mismatch") {
      const replay = await send(item, allowFar, freshSaveToken(await refreshToken(deadline), token) ?? token, deadline);
      clearTimeout(timer);
      if (saveToken.current !== generation) return;
      if (replay.ok) {
        rememberServer(item.spotId, replay.data);
        finishSave(item, next);
        return;
      }
    }
    clearTimeout(timer);
    if (!result.ok) {
      setPhase("error");
      setErrorCode(result.code);
      setError(adminErrorCopy(result.code));
      persist(next.map((entry) => entry.requestId === item.requestId ? { ...entry, status: "failed" } : entry));
      return;
    }
    rememberServer(item.spotId, result.data);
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

  const queueRef = useRef(queue);
  queueRef.current = queue;
  const onlineRef = useRef(online);
  onlineRef.current = online;

  /**
   * Sends this admin's queued edits in order, one at a time. Runs when field
   * check opens online, when the app returns to the foreground, and when the
   * connection comes back. A connection or session failure stops the flush so
   * later edits keep their order. A spot the server says changed is marked
   * failed (the server writes nothing for it) and the rest keep going.
   */
  async function flushQueue() {
    if (!props.userId || !onlineRef.current) return;
    const userId = props.userId;
    const pending = pendingFieldEdits(queueRef.current, userId);
    if (!pending.length) {
      setWaiting(false);
      return;
    }
    await withFlushLock(async () => {
      const token = freshSaveToken(await refreshToken(), props.accessToken);
      if (!token) return;
      const outcome = await flushPending({
        items: pending,
        token,
        refresh: refreshToken,
        send: (item, current) => send(item, item.allowFar, current),
      });
      setQueue((current) => applyFlush(current, outcome));
      for (const [, answer] of Object.entries(outcome.answers ?? {})) rememberServer(answer.spotId, answer.data);
      setWaiting(false);
      const sentItems = pending.filter((item) => outcome.sent.includes(item.requestId));
      if (sentItems.length) {
        const at = new Date().toISOString();
        setChecks((current) => {
          const next = { ...current };
          for (const item of sentItems) if (item.kind !== "undo") next[item.spotId] = { at, by: props.checkerName };
          return next;
        });
        let toasted: { spot: number; requestId: string } | null = null;
        for (const item of sentItems) {
          const shown = savedMoveToast({ kind: item.kind, requestId: item.requestId, spot: spotNumber(item.spotId) });
          if (shown) toasted = shown;
        }
        if (toasted) {
          setToast({ spot: toasted.spot, at: Date.now(), requestId: toasted.requestId });
          AccessibilityInfo.announceForAccessibility(`Spot ${toasted.spot} moved. Undo available.`);
        }
        props.onRefreshCatalog();
      }
      const rejectedCode = outcome.rejected[0]?.code ?? "";
      if (outcome.rejected.length && rejectedCode !== "possible_duplicate" && rejectedCode !== "too_far_from_community" && rejectedCode !== "dropped_with_location") {
        setNotice({ message: adminErrorCopy(rejectedCode || "spot_changed"), retry: () => setNotice(null) });
      }
      if (outcome.stopped) {
        const code = outcome.stopped === "session_expired" ? "session_expired" : "could_not_save";
        setNotice({ message: adminErrorCopy(code), retry: () => { setNotice(null); void flushRef.current(); } });
      }
    });
  }
  const flushRef = useRef(flushQueue);
  flushRef.current = flushQueue;

  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    wasOffline.current = false;
    if (!queueLoaded || !netKnown) return;
    void flushRef.current();
  }, [online, queueLoaded, netKnown, props.userId]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void flushRef.current();
    });
    return () => sub.remove();
  }, []);

  const recoveredPhoto = useRef<{ photoId: string; localPath: string } | null>(null);

  useEffect(() => {
    if (!props.userId) return;
    AsyncStorage.getItem(RECENT_PLANTS_KEY).then((text) => {
      const store = text ? JSON.parse(text) as Record<string, string[]> : null;
      setRecentIds(recentPlantIds(store, props.userId));
    }).catch(() => undefined);
    void recoverPendingFieldPhoto().then((photo) => {
      if (photo) recoveredPhoto.current = { photoId: photo.photoId, localPath: photo.localPath };
    });
  }, [props.userId]);

  useEffect(() => {
    if (!props.previewAdd) return;
    const plant = props.plants[0];
    if (!plant) return;
    const at = props.previewAdd.tooFar
      ? { latitude: CLUBHOUSE.latitude + 0.08, longitude: CLUBHOUSE.longitude }
      : { latitude: CLUBHOUSE.latitude, longitude: CLUBHOUSE.longitude };
    setAddFlow({
      step: "pin",
      plantId: plant.id,
      plantName: plant.commonName,
      requestId: "00000000-0000-4000-8000-000000000001",
      privateYard: props.previewAdd.privateYard,
      ownerOk: props.previewAdd.ownerOk,
      photos: [],
      accuracyM: 6,
      finding: false,
      query: "",
      showAll: false,
      saving: false,
      denied: false,
      allowNearby: false,
    });
    setSelected({ plantId: plant.id, number: 0, name: plant.commonName, locationId: "", latitude: at.latitude, longitude: at.longitude });
    setOrigin(at);
    setDraft(at);
    setSource("gps");
    setGpsLine("GPS accuracy ±6 m");
    setGpsWeak(false);
    setMoving(true);
  }, [props.previewAdd, props.plants]);

  useEffect(() => {
    if (!props.accessToken || props.previewAdd) return;
    let cancelled = false;
    const env = readCatalogEnv({
      EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    });
    if (!env.supabaseUrl || !env.anonKey) return;
    void callAdminRpc({
      origin: env.supabaseUrl,
      anonKey: env.anonKey,
      accessToken: props.accessToken,
      name: "admin_my_added_locations",
      body: {},
    }).then((result) => {
      if (cancelled || !result.ok) return;
      const spots = parseOwnYardSpots(result.data);
      if (!spots.length) return;
      setSessionSpots((current) => {
        const ids = new Set(current.map((spot) => spot.locationId));
        const extra = spots.filter((spot) => !ids.has(spot.locationId)).map((spot, index) => ({
          plantId: spot.plantId,
          number: 11001 + index,
          name: props.plants.find((plant) => plant.id === spot.plantId)?.commonName ?? spot.plantId,
          locationId: spot.locationId,
          latitude: spot.latitude,
          longitude: spot.longitude,
        }));
        return extra.length ? [...current, ...extra] : current;
      });
      setAddedVisit((current) => {
        const next = { ...current };
        for (const spot of spots) {
          if (next[spot.locationId]) continue;
          const chip = yardSpotChip(spot.status);
          next[spot.locationId] = {
            name: props.plants.find((plant) => plant.id === spot.plantId)?.commonName ?? spot.plantId,
            photos: 0,
            pending: chip === "Pending",
            chip,
          };
        }
        return next;
      });
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [props.accessToken, props.previewAdd, props.plants]);

  async function startAdd() {
    setSelected(null);
    setGroup([]);
    setAddFlow({
      step: "pick",
      plantId: null,
      plantName: "",
      requestId: newRequestId(),
      privateYard: false,
      ownerOk: false,
      photos: [],
      accuracyM: null,
      finding: true,
      query: "",
      showAll: false,
      saving: false,
      denied: false,
      allowNearby: false,
    });
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      setAddFlow((flow) => flow ? { ...flow, finding: false } : flow);
      return;
    }
    try {
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const accuracy = typeof current.coords.accuracy === "number" ? current.coords.accuracy : null;
      gpsFix.current = { latitude: current.coords.latitude, longitude: current.coords.longitude, accuracy };
      setAddFlow((flow) => flow ? { ...flow, accuracyM: accuracy, finding: false } : flow);
    } catch {
      setAddFlow((flow) => flow ? { ...flow, finding: false } : flow);
    }
  }

  function openAddPin(plant: { id: string; commonName: string }) {
    const fix = gpsFix.current;
    const at = fix ?? props.mapCenter ?? { latitude: CLUBHOUSE.latitude, longitude: CLUBHOUSE.longitude };
    const copy = gpsAccuracyCopy(fix?.accuracy ?? null);
    setAddFlow((flow) => flow ? {
      ...flow,
      step: "pin",
      plantId: plant.id,
      plantName: plant.commonName,
      accuracyM: fix?.accuracy ?? flow.accuracyM,
      finding: !fix,
    } : flow);
    setSelected({ plantId: plant.id, number: 0, name: plant.commonName, locationId: "", latitude: at.latitude, longitude: at.longitude });
    setOrigin(at);
    setDraft(at);
    setSource(fix ? "gps" : "drag");
    setGpsLine(fix ? copy.line : null);
    setGpsWeak(fix ? copy.weak : true);
    setMoving(true);
    setPhase("edit");
    props.onCenter(at.latitude, at.longitude);
  }

  function goToPhotos() {
    setMoving(false);
    setAddFlow((current) => {
      if (!current) return current;
      const recovered = recoveredPhoto.current;
      recoveredPhoto.current = null;
      const photos = recovered && current.photos.length < 5
        ? [...current.photos, { photoId: recovered.photoId, localPath: recovered.localPath, caption: photoCaption(current.plantName) }]
        : current.photos;
      return { ...current, step: "photos", photos };
    });
  }

  async function addPhotos(source: "camera" | "library", replaceId?: string) {
    const flow = addFlow;
    if (!flow) return;
    const remaining = replaceId ? 1 : Math.max(0, PHOTO_MAX - flow.photos.length);
    if (!remaining) return;
    const picked = await pickFieldPhotos({ source, remaining });
    if (picked.denied && source === "camera") {
      setAddFlow((current) => current ? { ...current, denied: true } : current);
      return;
    }
    setAddFlow((current) => {
      if (!current) return current;
      const caption = photoCaption(current.plantName);
      const next = picked.photos.map((photo) => ({ photoId: photo.photoId, localPath: photo.localPath, caption }));
      if (replaceId) {
        const old = current.photos.find((item) => item.photoId === replaceId);
        void deleteStoredPhoto(old?.localPath);
        return { ...current, denied: false, photos: current.photos.map((item) => (item.photoId === replaceId ? next[0] ?? item : item)) };
      }
      return { ...current, denied: false, photos: [...current.photos, ...next].slice(0, PHOTO_MAX) };
    });
  }

  function rememberPlant(plantId: string) {
    if (!props.userId) return;
    const userId = props.userId;
    AsyncStorage.getItem(RECENT_PLANTS_KEY).then((text) => {
      const store = text ? JSON.parse(text) as Record<string, string[]> : {};
      const next = rememberRecentPlant(store, userId, plantId);
      setRecentIds(next[userId] ?? []);
      return AsyncStorage.setItem(RECENT_PLANTS_KEY, JSON.stringify(next));
    }).catch(() => undefined);
  }

  function showSessionPin(input: { locationId: string; plantId: string; name: string; latitude: number; longitude: number; pending: boolean; photos: number; chip?: string }) {
    setAddedVisit((current) => ({ ...current, [input.locationId]: { name: input.name, photos: input.photos, pending: input.pending, chip: input.chip } }));
    setSessionSpots((current) => {
      const without = current.filter((spot) => spot.locationId !== input.locationId);
      return [...without, {
        plantId: input.plantId,
        number: 10001 + without.length,
        name: input.name,
        locationId: input.locationId,
        latitude: input.latitude,
        longitude: input.longitude,
      }];
    });
  }

  function failedAddCopy(item: FieldQueueItem): string {
    if (item.failureCode === "too_far_from_community") return `${TOO_FAR_TITLE}. ${TOO_FAR_BODY}`;
    if (item.failureCode === "possible_duplicate") {
      const near = props.plants.flatMap((plant) => plant.locations.map((spot) => ({ plant, spot }))).find((row) => row.spot.id === item.nearLocationId);
      return `⚠ ${duplicatePlaceLabel(near?.plant.commonName ?? item.plantName ?? "This plant", near?.spot.pathName)} was already added nearby.`;
    }
    return `⚠ Couldn't save the new ${item.plantName ?? "plant"} spot.`;
  }

  function retryFailedAdd(item: FieldQueueItem) {
    persist(queue.map((entry) => {
      const samePin = entry.requestId === item.requestId || (entry.kind === "add_photo" && (entry.locationId ?? entry.spotId.split("#")[0]) === item.spotId);
      return samePin ? { ...entry, status: "pending" as const } : entry;
    }));
  }

  function discardFailedAdd(item: FieldQueueItem) {
    const photos = queue.filter((entry) => entry.kind === "add_photo" && (entry.locationId ?? entry.spotId.split("#")[0]) === item.spotId);
    for (const photo of photos) void deleteStoredPhoto(photo.localPath);
    persist(queue.filter((entry) => entry.requestId !== item.requestId && !photos.some((photo) => photo.requestId === entry.requestId)));
    setSessionSpots((current) => current.filter((spot) => spot.locationId !== item.spotId));
  }

  function reopenFailedAdd(item: FieldQueueItem) {
    discardFailedAdd(item);
    const plant = props.plants.find((entry) => entry.id === item.plantId);
    if (!plant) return;
    gpsFix.current = { latitude: item.lat, longitude: item.lon, accuracy: item.accuracyM ?? null };
    setAddFlow({
      step: "pin",
      plantId: plant.id,
      plantName: plant.commonName,
      requestId: item.requestId,
      privateYard: item.privateYard === true,
      ownerOk: item.ownerOk === true,
      photos: [],
      accuracyM: item.accuracyM ?? null,
      finding: false,
      query: "",
      showAll: false,
      saving: false,
      denied: false,
      allowNearby: false,
    });
    openAddPin(plant);
  }

  function slotsFor(locationId: string): number {
    const plant = props.plants.find((item) => item.locations.some((spot) => spot.id === locationId) || item.photos.some((photo) => photo.locationId === locationId));
    return remainingFieldPhotoSlots(fieldPhotoCount(plant?.photos ?? [], locationId) + queuedFieldPhotoCount(queue, locationId));
  }

  function retargetFailedAdd(item: FieldQueueItem) {
    if (!item.nearLocationId || !props.userId) return;
    const room = slotsFor(item.nearLocationId);
    if (room <= 0) {
      setNotice({ message: fieldPhotoSlotCopy(0), retry: () => setNotice(null) });
      return;
    }
    const next = retargetPhotos({ queue, userId: props.userId, locationId: item.spotId, nearLocationId: item.nearLocationId, now: Date.now(), room });
    for (const path of next.droppedPaths) void deleteStoredPhoto(path);
    persist(next.queue.map((entry) => entry.kind === "add_photo" ? { ...entry, status: "pending" as const } : entry));
    setSessionSpots((current) => current.filter((spot) => spot.locationId !== item.spotId));
    if (next.droppedPaths.length) setNotice({ message: fieldPhotoSlotCopy(0), retry: () => setNotice(null) });
    void flushQueue();
  }

  async function saveFailedAsNew(item: FieldQueueItem) {
    if (!props.userId || !item.plantId) return;
    const photos = queue.filter((entry) => entry.kind === "add_photo" && (entry.locationId ?? entry.spotId.split("#")[0]) === item.spotId);
    const requestId = newRequestId();
    const rebuilt = addLocationQueue({
      userId: props.userId,
      plantId: item.plantId,
      plantName: item.plantName ?? item.plantId,
      requestId,
      latitude: item.lat,
      longitude: item.lon,
      source: item.source ?? "drag",
      accuracyM: item.accuracyM ?? null,
      privateYard: item.privateYard === true,
      ownerOk: item.ownerOk === true,
      allowNearby: true,
      photos: photos.map((photo) => ({ photoId: photo.photoId ?? photo.requestId, localPath: photo.localPath ?? "", caption: photo.caption ?? "" })),
      now: Date.now(),
    });
    const without = queue.filter((entry) => entry.requestId !== item.requestId && !photos.some((photo) => photo.requestId === entry.requestId));
    persist(rebuilt.reduce((next, entry) => enqueueFieldEdit(next, entry), without));
  }

  async function saveAddedLocation(allowNearby: boolean, existingId?: string) {
    const plantId = addFlow?.plantId;
    if (!plantId || !draft || !props.userId) return;
    if (!existingId && addDuplicate && !allowNearby) {
      setAskDuplicate({ ...addDuplicate, plant: addFlow?.plantName ?? "This plant" });
      return;
    }
    const flow = addFlow;
    if (!flow) return;
    const userId = props.userId;
    const point = draft;
    const saveState = addedLocationSave({ privateYard: flow.privateYard, ownerOk: flow.ownerOk });
    let drafts = flow.photos;
    if (existingId) {
      const plant = props.plants.find((item) => item.id === plantId);
      const used = fieldPhotoCount(plant?.photos ?? [], existingId) + queuedFieldPhotoCount(queue, existingId);
      const split = photosWithinCap(flow.photos, used);
      drafts = split.accepted;
      for (const photo of split.refused) void deleteStoredPhoto(photo.localPath);
      if (!drafts.length) {
        setAddFlow((current) => current ? { ...current, saving: false } : current);
        setNotice({ message: fieldPhotoSlotCopy(0), retry: () => setNotice(null) });
        return;
      }
    }
    const items = addLocationQueue({
      userId,
      plantId,
      plantName: flow.plantName,
      requestId: existingId ? newRequestId() : flow.requestId,
      latitude: point.latitude,
      longitude: point.longitude,
      source,
      accuracyM: flow.accuracyM,
      privateYard: flow.privateYard,
      ownerOk: flow.ownerOk,
      allowNearby,
      photos: drafts,
      now: Date.now(),
      existingLocationId: existingId,
    });
    setAddFlow((current) => current ? { ...current, saving: true } : current);
    const finishLocal = (queued: boolean) => {
      rememberPlant(plantId);
      const locationId = existingId ? "" : fieldLocationId(plantId, flow.requestId);
      if (locationId) {
        showSessionPin({
          locationId,
          plantId,
          name: flow.plantName,
          latitude: point.latitude,
          longitude: point.longitude,
          pending: saveState.pending,
          photos: drafts.length,
          chip: saveState.privateYard ? (saveState.pending ? "Pending" : "Hidden") : undefined,
        });
      }
      const capped = Boolean(existingId) && drafts.length < flow.photos.length;
      setToast({
        spot: 0,
        at: Date.now(),
        requestId: items[0]?.requestId ?? flow.requestId,
        queued,
        locationId: locationId || undefined,
        message: capped
          ? fieldPhotoSlotCopy(0)
          : existingId
          ? `Photos added to ${duplicatePlaceLabel(flow.plantName, addDuplicate?.pathName)}.`
          : addedToast({
              plant: flow.plantName,
              photos: drafts.length,
              pending: saveState.pending,
              queued,
              privateYard: saveState.privateYard,
              ownerOk: saveState.ownerOk,
            }),
      });
      setAddFlow(null);
      setMoving(false);
      setDraft(null);
      setSelected(null);
      setAskDuplicate(null);
      props.onRefreshCatalog();
    };
    if (!online) {
      persist(items.reduce((next, item) => enqueueFieldEdit(next, item), queue));
      finishLocal(true);
      return;
    }
    const token = freshSaveToken(await refreshToken(), props.accessToken);
    if (!token) {
      persist(items.reduce((next, item) => enqueueFieldEdit(next, item), queue));
      finishLocal(true);
      return;
    }
    let photos = items.filter((item) => item.kind === "add_photo");
    let locationToken = token;
    if (!existingId) {
      const location = items[0]!;
      let result = await send(location, false, locationToken);
      if (!result.ok && result.code === "session_expired") {
        const refreshed = await refreshToken();
        if (refreshed && refreshed !== locationToken) {
          locationToken = refreshed;
          result = await send(location, false, locationToken);
        }
      }
      const softNear = result.ok ? null : (result.data as { near_location_id?: string } | undefined)?.near_location_id;
      if (!result.ok && result.code === "possible_duplicate") {
        const named = duplicateFromServer({ data: result.data, plants: props.plants });
        setAddFlow((current) => current ? { ...current, saving: false } : current);
        setAskDuplicate({ ...named.hit, plant: named.plant });
        return;
      }
      if (!result.ok && result.code === "session_expired") {
        persist(items.reduce((next, item) => enqueueFieldEdit(next, item), queue));
        setNotice({ message: adminErrorCopy("session_expired"), retry: () => { setNotice(null); void flushQueue(); } });
        setAddFlow(null);
        setMoving(false);
        setDraft(null);
        setSelected(null);
        setAskDuplicate(null);
        return;
      }
      if (!result.ok && (result.code === "could_not_save" || result.code === "timeout" || result.code === "server_error")) {
        persist(items.reduce((next, item) => enqueueFieldEdit(next, item), queue));
        finishLocal(true);
        return;
      }
      if (!result.ok) {
        persist(enqueueFieldEdit(queue, { ...location, status: "failed", failureCode: result.code, nearLocationId: softNear ?? undefined }));
        setAddFlow(null);
        setMoving(false);
        setDraft(null);
        return;
      }
    }
    let tokenNow = locationToken;
    const leftover: FieldQueueItem[] = [];
    for (let index = 0; index < photos.length; index += 1) {
      const photo = photos[index]!;
      let result = await send(photo, false, tokenNow);
      if (!result.ok && result.code === "session_expired") {
        const refreshed = await refreshToken();
        if (refreshed && refreshed !== tokenNow) {
          tokenNow = refreshed;
          result = await send(photo, false, tokenNow);
        }
      }
      if (result.ok) continue;
      if (result.code === "session_expired" || saveFailureKind(result.code) === "permanent") {
        if (result.code === "session_expired") {
          persist(photos.slice(index).reduce((next, item) => enqueueFieldEdit(next, item), queue));
        }
        setNotice({
          message: result.code === "too_many_photos"
            ? fieldPhotoSlotCopy(0)
            : adminErrorCopy(result.code),
          retry: result.code === "session_expired"
            ? () => { setNotice(null); void flushQueue(); }
            : () => setNotice(null),
        });
        if (!existingId) {
          showSessionPin({
            locationId: fieldLocationId(plantId, flow.requestId),
            plantId,
            name: flow.plantName,
            latitude: point.latitude,
            longitude: point.longitude,
            pending: saveState.pending,
            photos: result.code === "session_expired" ? photos.length : index,
            chip: saveState.privateYard ? (saveState.pending ? "Pending" : "Hidden") : undefined,
          });
        }
        setAddFlow(null);
        setMoving(false);
        setDraft(null);
        setSelected(null);
        setAskDuplicate(null);
        props.onRefreshCatalog();
        return;
      }
      leftover.push(...photos.slice(index));
      break;
    }
    if (leftover.length) persist(leftover.reduce((next, item) => enqueueFieldEdit(next, item), queue));
    finishLocal(leftover.length > 0);
  }

  async function removeAddedSpot(spot: SpotRef) {
    if (!props.userId) return;
    const plan = planUndoAdded({
      queue,
      userId: props.userId,
      locationId: spot.locationId,
      now: Date.now(),
      requestId: newRequestId(),
    });
    for (const path of plan.localPaths) void deleteStoredPhoto(path);
    const removal = plan.queue.find((item) => item.kind === "remove_added");
    if (!plan.sendRemove || !removal) {
      persist(plan.queue);
    } else if (!online) {
      persist(plan.queue);
    } else {
      const token = freshSaveToken(await refreshToken(), props.accessToken);
      if (!token) {
        persist(plan.queue);
      } else {
        const result = await send(removal, false, token);
        const files = result.ok && result.data && typeof result.data === "object" && Array.isArray((result.data as { files?: unknown }).files)
          ? (result.data as { files: string[] }).files
          : [];
        if (!result.ok) {
          persist(plan.queue);
        } else {
          const deleter: FieldQueueItem = { ...removal, kind: "delete_files", files, requestId: newRequestId(), spotId: `files:${spot.locationId}` };
          const deleted = await send(deleter, false, token);
          persist(deleted.ok ? plan.queue.filter((item) => item !== removal) : enqueueFieldEdit(plan.queue.filter((item) => item !== removal), deleter));
        }
      }
    }
    setSessionSpots((current) => current.filter((item) => item.locationId !== spot.locationId));
    setAddedVisit((current) => {
      const next = { ...current };
      delete next[spot.locationId];
      return next;
    });
    setSelected(null);
    setToast({ spot: 0, at: Date.now(), requestId: "removed", message: "New spot removed." });
  }

  function cancelMove() {
    setMoving(false);
    setPhase("edit");
    setDraft(null);
    if (origin) props.onCenter(origin.latitude, origin.longitude);
  }

  function requestClose() {
    if (addFlow) {
      setAskLeave("add");
      return;
    }
    const queued = mine.filter((item) => item.status === "pending" || item.status === "saving").length;
    const reason = fieldCheckLeave({ moving, movedMeters: moved, queued });
    if (reason) {
      setAskLeave(reason);
      return;
    }
    if (moving) {
      cancelMove();
      return;
    }
    props.onClose();
  }

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (askLeave) {
        setAskLeave(null);
        return true;
      }
      requestClose();
      return true;
    });
    return () => sub.remove();
  });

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
      <View
        onLayout={(event) => {
          const height = Math.round(event.nativeEvent.layout.height);
          setTopChrome(height);
          props.onTopHeight?.(height);
        }}
      >
      <StatusBar barStyle="light-content" backgroundColor="#1E5A85" />
      <View
        style={{ paddingTop: props.safeTop }}
        onLayout={(event) => {
          const { y, height } = event.nativeEvent.layout;
          props.onBarBottom?.(Math.round(y + height));
        }}
      >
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
      {!online && !moving ? (
        <View style={styles.offline}>
          <View style={styles.cloud}>
            <View style={styles.cloudPuff} />
            <View style={styles.cloudPuffSmall} />
            <View style={styles.cloudSlash} />
          </View>
          <AppText style={styles.offlineCopy} maxFontSizeMultiplier={1.5}>{props.tilesMissing
            ? "You're offline. Part of the map didn't load. Changes will save when you're back online."
            : "You're offline. Changes will save when you're back online."}</AppText>
        </View>
      ) : null}
      {online && (props.tileBanner ?? 0) > 0 ? (
        <View testID="tile-banner-space" pointerEvents="none" style={{ height: Math.round(props.tileBanner ?? 0) + 16 }} />
      ) : null}
      </View>
      {moving && draft && origin ? (
        <View
          testID="move-strip"
          pointerEvents={phase === "saving" ? "auto" : "none"}
          style={[styles.hud, { minHeight: moveStripMin }]}
          onLayout={(event) => {
            const { x, y, width, height } = event.nativeEvent.layout;
            const next = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
            setStripBox((box) => (box.x === next.x && box.y === next.y && box.width === next.width && box.height === next.height ? box : next));
          }}
        >
          <View testID="move-pin" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.movePin}>
            <View style={styles.movePinDot} />
          </View>
          {!placing && showWasHereMarker(movedMeters(origin, draft)) ? (
            <>
              {/* Over the 40% ghost of the old pin: 3dp trail red with a 2dp white halo (VC54 a). */}
              <View
                testID="was-here-halo"
                pointerEvents="none"
                style={[styles.wasHereHalo, { transform: [{ translateX: wasHereRing.x }, { translateY: wasHereRing.y }] }]}
              >
                <View testID="was-here-ring" style={styles.wasHereRing} />
              </View>
              {wasHereLabel ? (
                <View testID="was-here" style={[styles.wasHere, { width: wasHereLabel.width, transform: [{ translateX: wasHereLabel.left }, { translateY: wasHereLabel.top }] }]}>
                  {/* Never truncated (VC55 item 1): no numberOfLines, the width fits the phrase. */}
                  <AppText maxFontSizeMultiplier={WAS_HERE_MAX_SCALE}>{wasHereLabel.text}</AppText>
                </View>
              ) : null}
            </>
          ) : null}
          <View style={styles.scaleRow}>
            <View testID="scale-bar" style={[styles.scaleBar, { width: bar.width }]} />
            <AppText testID="scale-label">{`${bar.meters} m`}</AppText>
          </View>
        </View>
      ) : (
        <View style={[styles.hud, selected ? styles.hudSheet : null]} />
      )}
      {moving && draft && origin ? (
        <View
          testID="move-panel"
          style={[styles.panelWrap, placing && styles.addPanel]}
          onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            if (height <= 0) return;
            props.onPanelHeight?.(height);
            props.onCoverHeight?.(height);
            if (panelSeen.current === height) return;
            panelSeen.current = height;
            if (movedMeters(origin, draft) < 1) props.onCenter(origin.latitude, origin.longitude);
          }}
        >
        <View style={styles.panelScroll}>
        <ScrollView
          ref={moveScrollRef}
          testID="move-scroll"
          style={styles.panelScroll}
          contentContainerStyle={styles.panel}
          scrollEventThrottle={32}
          onLayout={(event) => {
            // Read the height now: RN releases the event when this handler returns,
            // before the updater runs (VC51-01).
            const view = Math.round(event.nativeEvent.layout.height);
            setPanelFit((fit) => (fit.view === view ? fit : { ...fit, view }));
          }}
          onContentSizeChange={(_width, height) => setPanelFit((fit) => ({ ...fit, content: Math.round(height) }))}
          onScroll={(event) => {
            const y = Math.round(event.nativeEvent.contentOffset.y);
            setPanelFit((fit) => (fit.y === y ? fit : { ...fit, y }));
          }}
        >
          {/* Only the footer is pinned; the title and helper scroll (VC53 item 2). */}
          {/* vc56 item 1: the title (two lines at most), then the arrows, then the helper lines, so Up/Down
              are above the fade on the first render at every text size, online and offline. */}
          <AppText style={styles.movingTitle} maxFontSizeMultiplier={1.5} numberOfLines={2} ellipsizeMode="tail">{placing ? `New spot: ${addFlow?.plantName ?? "plant"}` : `Moving: ${selected?.name ?? "plant"} · Spot ${selected?.number ?? ""}`}</AppText>
          {moveArrowLayout(props.fontScale) === "row" ? (
            <View testID="arrow-row" style={styles.crossRow}>
              {arrowButton("left")}
              {arrowButton("up")}
              {arrowButton("down")}
              {arrowButton("right")}
            </View>
          ) : (
            <View testID="arrow-row" style={styles.cross}>
              <View style={styles.crossRow}>
                {arrowButton("up")}
                {arrowButton("down")}
              </View>
              <View style={styles.crossRow}>
                {arrowButton("left")}
                {arrowButton("right")}
              </View>
            </View>
          )}
          <AppText maxFontSizeMultiplier={1.5}>{moveInstruction(props.fontScale)}</AppText>
          {/* The label didn't fit on the strip: say what the red ring is here instead (VC55 item 1). */}
          {!placing && showWasHereMarker(movedMeters(origin, draft)) && !wasHereLabel ? (
            <AppText testID="was-here-key" maxFontSizeMultiplier={1.5}>{WAS_HERE_KEY}</AppText>
          ) : null}
          {gpsLine ? <AppText style={styles.gpsLine} maxFontSizeMultiplier={1.5}>{gpsLine}</AppText> : null}
          {gpsWeak ? <AppText style={styles.gpsLine} maxFontSizeMultiplier={1.5}>GPS is weak here. Check the pin before saving.</AppText> : null}
          {!online ? (
            <View testID="move-offline" style={styles.moveOffline}>
              <WifiOffIcon />
              <AppText style={styles.offlineCopy} maxFontSizeMultiplier={1.5}>{"Offline. Saves when you're back online."}</AppText>
            </View>
          ) : null}
          <View
            testID="step-row"
            style={scaleAtLeast(props.fontScale, 1.3) ? styles.cross : styles.stepLine}
            onLayout={(event) => {
              const { y, height } = event.nativeEvent.layout;
              const next = { y: Math.round(y), height: Math.round(height) };
              setStepBox((box) => (box.y === next.y && box.height === next.height ? box : next));
            }}
          >
          <View style={[styles.steps, scaleAtLeast(props.fontScale, 1.3) ? null : styles.stepsFill]}>
            {([1, 5, 20] as const).map((size) => (
              <Pressable
                key={size}
                accessibilityRole="button"
                accessibilityLabel={stepAccessibilityLabel(size, step === size)}
                onPress={() => chooseStep(size)}
                disabled={phase === "saving"}
                accessibilityState={{ disabled: phase === "saving", selected: step === size }}
                style={[styles.step, styles.stepEqual, step === size && styles.stepOn, phase === "saving" && styles.controlOff]}
              >
                <View style={styles.stepLabel}>
                  <AppText kind="button" maxFontSizeMultiplier={1.5} color={phase === "saving" ? "#544A42" : step === size ? theme.colors.onColor : theme.colors.ink}>
                    {stepChipLabel(size, step)}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
          </View>
          {placing && addFlow ? (
            <AddPlantPinExtras
              fontScale={props.fontScale}
              duplicateCopy={addDuplicate ? duplicateCardCopy(addFlow.plantName, addDuplicate) : null}
              privateYard={addFlow.privateYard}
              ownerOk={addFlow.ownerOk}
              onToggleYard={(value) => setAddFlow((current) => current ? { ...current, privateYard: value, ownerOk: value ? current.ownerOk : false } : current)}
              onToggleOwner={(value) => setAddFlow((current) => current ? { ...current, ownerOk: value } : current)}
              onUseLocation={() => void applyCurrentLocation()}
              onSeeDuplicate={() => {
                if (!addDuplicate) return;
                const spot = props.plants.flatMap((plant) => plant.locations).find((item) => item.id === addDuplicate.id);
                if (spot) props.onCenter(spot.latitude, spot.longitude);
              }}
            />
          ) : null}
          {placing && addFlow?.finding ? (
            <AppText maxFontSizeMultiplier={1.5}>Finding you… Drag the map to put the pin on the plant.</AppText>
          ) : null}
          {placing && addTooFar ? <TooFarBox onUseLocation={() => void applyCurrentLocation()} /> : null}
        </ScrollView>
          {moreBelow ? (
            <View testID="move-fade" pointerEvents="none" style={styles.fade}>
              <View style={[styles.fadeBand, { opacity: 0.15 }]} />
              <View style={[styles.fadeBand, { opacity: 0.35 }]} />
              <View style={[styles.fadeBand, { opacity: 0.6 }]} />
              <View style={[styles.fadeBand, { opacity: 0.85 }]} />
            </View>
          ) : null}
        </View>
          {/* Pinned footer line: the live "Moved" value, and the cue right-aligned when needed (VC54 c). */}
          {/* From 1.5x the footer stacks: "Moved" on its own line, then the cue as a full-width button (VC55 item 3). */}
          <View testID="move-footer" style={[styles.moveFooter, footerStacked && styles.moveFooterStacked]}>
            {placing ? (
              <AppText maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite" style={[styles.moved, footerStacked && styles.movedStacked]} numberOfLines={online ? 1 : 2}>{gpsLine ? `Pin here · ${gpsLine}` : "Pin here · GPS accuracy unknown"}</AppText>
            ) : (
              <AppText maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite" style={[styles.moved, footerStacked && styles.movedStacked]} numberOfLines={online ? 1 : 2}>{moveStatusLabel(moved, !online)}</AppText>
            )}
            {showMoreCue ? (
              <Pressable
                testID="more-cue"
                accessibilityRole="button"
                accessibilityLabel="More controls below. Scrolls to the step sizes."
                onPress={() => moveScrollRef.current?.scrollTo({
                  y: cueScrollTarget({ stepY: stepBox.y, stepHeight: stepBox.height, view: panelFit.view, content: panelFit.content }),
                  animated: true,
                })}
                style={[styles.moreCue, footerStacked && styles.moreCueStacked]}
              >
                <AppText maxFontSizeMultiplier={1.5} style={styles.moreCueText}>More controls below ▾</AppText>
              </Pressable>
            ) : null}
          </View>
          {phase === "error" && !placing ? (
            <View accessibilityRole="alert" style={styles.error}>
              <AppText style={styles.warnIcon}>⚠</AppText>
              <AppText style={styles.errorText}>{error}</AppText>
            </View>
          ) : null}
          <View style={[styles.actions, { paddingBottom: 16 + safeBottom }]}>
            {placing ? (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel" onPress={() => setAskLeave("add")} style={styles.cancel}>
                  <AppText kind="button">Cancel</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Next: photos"
                  disabled={addTooFar}
                  onPress={goToPhotos}
                  style={[styles.save, addTooFar && styles.saveOff]}
                >
                  <AppText kind="button" color={addTooFar ? "#544A42" : theme.colors.onColor}>Next: photos</AppText>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable accessibilityRole="button" accessibilityLabel="Cancel move" disabled={phase === "saving"} accessibilityState={{ disabled: phase === "saving" }} onPress={cancelMove} style={[styles.cancel, phase === "saving" && styles.controlOff]}>
                  <AppText kind="button" color={phase === "saving" ? "#544A42" : theme.colors.ink}>Cancel</AppText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={waiting ? "Waiting to save" : phase === "error" ? "Try again" : phase === "saving" ? "Saving" : "Save"}
                  disabled={phase === "saving" || waiting || moved === 0}
                  onPress={() => (phase === "error" ? tryAgain() : void save(false))}
                  style={[styles.save, (waiting || (moved === 0 && phase !== "error")) && styles.saveOff, phase === "saving" && styles.saving, phase === "error" && styles.tryAgain]}
                >
                  {phase === "saving" ? <View style={styles.spinner} /> : null}
                  <AppText kind="button" color={phase === "saving" || waiting || (moved === 0 && phase !== "error") ? "#544A42" : theme.colors.onColor}>
                    {waiting ? "Waiting to save" : phase === "saving" ? "Saving…" : phase === "error" ? (errorCode === "not_admin" ? "Sign in" : "Try again") : "Save"}
                  </AppText>
                </Pressable>
              </>
            )}
          </View>
        </View>
      ) : addFlow?.step === "pick" ? (
        <ScrollView style={styles.idleScroll} contentContainerStyle={styles.idle}>
          <AddPlantPicker
            plants={props.plants}
            recentIds={recentIds}
            showAll={addFlow.showAll}
            query={addFlow.query}
            fontScale={props.fontScale}
            onQuery={(value) => setAddFlow((current) => current ? { ...current, query: value } : current)}
            onShowAll={() => setAddFlow((current) => current ? { ...current, showAll: true } : current)}
            onPick={(plant) => openAddPin(plant)}
            onCancel={() => setAskLeave("add")}
          />
        </ScrollView>
      ) : addFlow?.step === "photos" ? (
        <ScrollView style={styles.idleScroll} contentContainerStyle={styles.idle}>
          <AddPlantPhotos
            plantName={addFlow.plantName}
            count={addFlow.photos.length}
            remaining={Math.max(0, PHOTO_MAX - addFlow.photos.length)}
            privateYard={addFlow.privateYard}
            fontScale={props.fontScale}
            saving={addFlow.saving}
            denied={addFlow.denied}
            photos={addFlow.photos}
            onTake={() => void addPhotos("camera")}
            onLibrary={() => void addPhotos("library")}
            onRemove={(photoId) => {
              const photo = addFlow.photos.find((item) => item.photoId === photoId);
              void deleteStoredPhoto(photo?.localPath);
              setAddFlow((current) => current ? { ...current, photos: current.photos.filter((item) => item.photoId !== photoId) } : current);
            }}
            onRetake={(photoId) => void addPhotos("camera", photoId)}
            onBack={() => {
              setAddFlow((current) => current ? { ...current, step: "pin" } : current);
              setMoving(true);
            }}
            onSave={() => void saveAddedLocation(false)}
          />
        </ScrollView>
      ) : group.length > 1 ? (
        <View
          testID="group-list"
          style={styles.sheetWrap}
          onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            if (height > 0) props.onCoverHeight?.(height);
          }}
        >
          <ScrollView contentContainerStyle={styles.sheet}>
            <AppText kind="title3" accessibilityRole="header">{`${group.length} spots here`}</AppText>
            {group.map((spot) => (
              <Pressable
                key={spot.locationId}
                accessibilityRole="button"
                accessibilityLabel={`${spot.name} · Spot ${spot.number}`}
                onPress={() => {
                  setGroup([]);
                  setSelected(spot);
                  // The sheet that replaces the list may keep the same height,
                  // so its layout won't re-center: do it here (VC50-04).
                  props.onCenter(spot.latitude, spot.longitude);
                }}
                style={[styles.sheetButton, styles.sheetPlain]}
              >
                <AppText kind="button" color={theme.colors.sky}>{`${spot.name} · Spot ${spot.number}`}</AppText>
              </Pressable>
            ))}
            <Pressable accessibilityRole="button" accessibilityLabel="Close spot list" onPress={() => setGroup([])} style={[styles.sheetButton, styles.sheetClose]}>
              <AppText kind="button">Close</AppText>
            </Pressable>
          </ScrollView>
        </View>
      ) : selected ? (
        <View
          testID="spot-card"
          style={[styles.sheetWrap, { maxHeight: fieldCardMaxHeight(screen.height), paddingBottom: 8 + safeBottom }]}
          onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            if (height <= 0) return;
            props.onPanelHeight?.(0);
            props.onCoverHeight?.(height);
            props.onCenter(selected.latitude, selected.longitude);
          }}
        >
          <ScrollView style={styles.panelScroll} contentContainerStyle={styles.sheet}>
            <AppText kind="title3">{`${selected.name} · Spot ${selected.number}`}</AppText>
            <AppText>{lastCheckedLine(checks[selected.locationId]?.at ?? null, checks[selected.locationId]?.by ?? null)}</AppText>
            {spotWaitingToSave(mine, selected.locationId) ? (
              <View style={styles.waitingRow}>
                <AppText style={styles.sheetIcon}>◷</AppText>
                <AppText style={styles.errorText}>{waitingRowCopy(online)}</AppText>
              </View>
            ) : null}
{notice ? (
              <View accessibilityRole="alert" style={[styles.error, styles.noticeBox]}>
                <AppText style={styles.warnIcon}>⚠</AppText>
                <AppText style={styles.errorText}>{notice.message}</AppText>
                <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={notice.retry} style={[styles.cancel, styles.noticeRetry]}>
                  <AppText kind="button">Try again</AppText>
                </Pressable>
              </View>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="Position confirmed" disabled={confirmSaving} accessibilityState={{ disabled: confirmSaving }} onPress={() => askToConfirm(selected)} style={[styles.sheetButton, confirmSaving && styles.controlOff]}>
              <AppText style={styles.sheetIcon} maxFontSizeMultiplier={1}>✓</AppText>
              <AppText kind="button" color={theme.colors.onColor}>Position confirmed</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Move pin" onPress={() => beginMove(selected, selected, "drag", null, false)} style={[styles.sheetButton, styles.sheetSky]}>
              <AppText style={styles.sheetIcon} maxFontSizeMultiplier={1}>✛</AppText>
              <AppText kind="button" color={theme.colors.onColor}>Move pin</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={() => void applyCurrentLocation()} style={[styles.sheetButton, styles.sheetPlain]}>
              <AppText style={styles.sheetIcon} maxFontSizeMultiplier={1}>◎</AppText>
              <AppText kind="button" color={theme.colors.sky}>Use my current location</AppText>
            </Pressable>
            {addedVisit[selected.locationId] ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Remove this new spot" onPress={() => void removeAddedSpot(selected)} style={[styles.sheetButton, styles.sheetPlain]}>
                <AppText kind="button">Remove this new spot</AppText>
              </Pressable>
            ) : null}
            {toast && toast.spot === selected.number ? (
              <Pressable accessibilityRole="button" accessibilityLabel={undoBusy ? "Undoing" : "Undo last move"} disabled={undoBusy} accessibilityState={{ disabled: undoBusy, busy: undoBusy }} onPress={() => void undoLast()} style={[styles.sheetButton, styles.sheetPlain]}>
                <AppText kind="button">{undoBusy ? "Undoing…" : "Undo last move"}</AppText>
              </Pressable>
            ) : null}
          </ScrollView>
          {/* Close stays put below the scrolling part (VC53 item 1). */}
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => { setSelected(null); props.onPanelHeight?.(0); }} style={[styles.sheetButton, styles.sheetClose, styles.sheetPinned]}>
            <AppText kind="button">Close</AppText>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          testID="idle-panel"
          style={styles.idleScroll}
          contentContainerStyle={styles.idle}
          onLayout={(event) => props.onCoverHeight?.(Math.round(event.nativeEvent.layout.height))}
        >
          <Pressable accessibilityRole="button" accessibilityLabel="Add plant here" onPress={() => void startAdd()} style={styles.addPlant}>
            <AppText kind="button" color={theme.colors.sky} maxFontSizeMultiplier={1.5}>＋ Add plant here</AppText>
          </Pressable>
          {failedAdd ? (
            <View accessibilityRole="alert" style={[styles.error, styles.noticeBox]}>
              <AppText style={styles.warnIcon}>⚠</AppText>
              <AppText style={styles.errorText}>{failedAddCopy(failedAdd)}</AppText>
              {failedAdd.failureCode === "too_far_from_community" ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Move pin" onPress={() => reopenFailedAdd(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Move pin</AppText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Delete" onPress={() => discardFailedAdd(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Delete</AppText>
                  </Pressable>
                </>
              ) : failedAdd.failureCode === "possible_duplicate" ? (
                <>
                  <AppText>{fieldPhotoSlotCopy(failedAdd.nearLocationId ? slotsFor(failedAdd.nearLocationId) : 0)}</AppText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add photos to that spot"
                    disabled={!failedAdd.nearLocationId || slotsFor(failedAdd.nearLocationId) <= 0}
                    accessibilityState={{ disabled: !failedAdd.nearLocationId || slotsFor(failedAdd.nearLocationId) <= 0 }}
                    onPress={() => retargetFailedAdd(failedAdd)}
                    style={[styles.save, failedAdd.nearLocationId && slotsFor(failedAdd.nearLocationId) <= 0 && styles.controlOff]}
                  >
                    <AppText kind="button" color={theme.colors.onColor}>Add photos to that spot</AppText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Save as new anyway" onPress={() => void saveFailedAsNew(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Save as new anyway</AppText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Discard" onPress={() => discardFailedAdd(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Discard</AppText>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={() => retryFailedAdd(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Try again</AppText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Discard" onPress={() => discardFailedAdd(failedAdd)} style={styles.cancel}>
                    <AppText kind="button">Discard</AppText>
                  </Pressable>
                </>
              )}
            </View>
          ) : null}
          <AppText maxFontSizeMultiplier={1.5}>Tap a pin to check it or move it.</AppText>
          {/* Always shown. The panel scrolls when space is tight (UI Designer, vc48). */}
          <AppText maxFontSizeMultiplier={1.5}>{HOLD_HINT}</AppText>
          {notice ? (
            <View accessibilityRole="alert" style={[styles.error, styles.noticeBox]}>
              <AppText style={styles.warnIcon}>⚠</AppText>
              <AppText style={styles.errorText}>{notice.message}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Try again" onPress={notice.retry} style={[styles.cancel, styles.noticeRetry]}>
                <AppText kind="button">Try again</AppText>
              </Pressable>
            </View>
          ) : null}
          <AppText maxFontSizeMultiplier={1.5} numberOfLines={2}>{`Checked today: ${checked} of ${pins.length} spots`}</AppText>
        </ScrollView>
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
                  askToConfirm(spot);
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
          <AppText color={theme.colors.onColor} maxFontSizeMultiplier={1.5}>{toast.message ? toast.message : toast.queued ? queuedSaveToast(toast.spot) : `Spot ${toast.spot} moved.`}</AppText>
          <AppText color={theme.colors.onColor} maxFontSizeMultiplier={1.5}>Undo for 10 sec</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={undoBusy ? "Undoing" : "Undo"} disabled={undoBusy || Boolean(toast.message && !toast.locationId)} accessibilityState={{ disabled: undoBusy }} onPress={() => {
            if (toast.locationId) {
              const spot = sessionSpots.find((item) => item.locationId === toast.locationId);
              if (spot) void removeAddedSpot(spot);
              return;
            }
            if (!toast.message) void undoLast();
          }} style={styles.toastUndo}>
            <AppText kind="button" maxFontSizeMultiplier={1.5}>{undoBusy ? "Undoing…" : "Undo"}</AppText>
          </Pressable>
        </View>
      ) : null}
      <Modal visible={askConfirm != null} transparent animationType="fade" onRequestClose={() => { if (!confirmSaving) setAskConfirm(null); }}>
        <View style={styles.modal}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <AppText kind="title2" accessibilityRole="header">{CONFIRM_SPOT_QUESTION}</AppText>
            {askConfirm ? <AppText kind="title3">{`${askConfirm.name} · Spot ${askConfirm.number}`}</AppText> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmSaving ? "Saving" : "Yes"}
              disabled={confirmSaving}
              accessibilityState={{ disabled: confirmSaving, busy: confirmSaving }}
              onPress={() => {
                const target = askConfirm;
                if (!target || confirmSaving) return;
                setConfirmSaving(true);
                void confirmSpot(target).finally(() => {
                  setConfirmSaving(false);
                  setAskConfirm(null);
                });
              }}
              style={[styles.arrow, styles.confirmButton, confirmSaving && styles.saving]}
            >
              {confirmSaving ? <View style={styles.spinner} /> : null}
              <AppText kind="button" color={confirmSaving ? "#544A42" : theme.colors.onColor}>{confirmSaving ? "Saving…" : "Yes"}</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel" disabled={confirmSaving} accessibilityState={{ disabled: confirmSaving }} onPress={() => setAskConfirm(null)} style={[styles.cancel, styles.confirmButton, confirmSaving && styles.controlOff]}>
              <AppText kind="button">Cancel</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={askLarge} transparent animationType="fade" onRequestClose={() => setAskLarge(false)}>
        <View style={styles.modal}>
          <View style={styles.dialog}>
            <AppText kind="title3">⚠ Big move</AppText>
            <AppText>{bigMoveCopy(selected?.name ?? "this plant", selected?.number ?? 0, moved)}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => setAskLarge(false)} style={styles.arrow}>
              <AppText kind="button" color={theme.colors.onColor}>Go back</AppText>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Save move" onPress={() => { setAskLarge(false); void save(true); }} style={styles.saveMove}>
              <AppText kind="button" color={theme.colors.terracotta}>Save move</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={askLeave != null} transparent animationType="fade" onRequestClose={() => setAskLeave(null)}>
        <View style={styles.modal}>
          <View style={styles.dialog}>
            <AppText kind="title3">{askLeave === "queue" ? "A change is waiting to save. Leave field check?" : askLeave === "add" ? "Discard this new location?" : "Leave without saving the move?"}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={askLeave === "queue" ? "Stay" : "Keep editing"} onPress={() => setAskLeave(null)} style={styles.arrow}>
              <AppText kind="button" color={theme.colors.onColor}>{askLeave === "queue" ? "Stay" : "Keep editing"}</AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={askLeave === "queue" ? "Leave" : "Discard"}
              onPress={() => {
                const leaving = askLeave;
                setAskLeave(null);
                if (leaving === "add") {
                  for (const photo of addFlow?.photos ?? []) void deleteStoredPhoto(photo.localPath);
                  setAddFlow(null);
                  setMoving(false);
                  setDraft(null);
                  return;
                }
                setMoving(false);
                props.onClose();
              }}
              style={styles.cancel}
            >
              <AppText kind="button">{askLeave === "queue" ? "Leave" : "Discard"}</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal visible={askDuplicate != null} transparent animationType="fade" onRequestClose={() => setAskDuplicate(null)}>
        <View style={styles.modal}>
          <View style={styles.dialog}>
            <AppText kind="title3">⚠ Possible duplicate</AppText>
            <AppText>{askDuplicate ? duplicateDialogBody(askDuplicate.plant, askDuplicate) : ""}</AppText>
            <AppText>{fieldPhotoSlotCopy(askDuplicate ? slotsFor(askDuplicate.id) : 0)}</AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add photos to that spot"
              disabled={!askDuplicate || slotsFor(askDuplicate.id) <= 0}
              accessibilityState={{ disabled: !askDuplicate || slotsFor(askDuplicate.id) <= 0 }}
              onPress={() => void saveAddedLocation(false, askDuplicate?.id)}
              style={[styles.arrow, askDuplicate && slotsFor(askDuplicate.id) <= 0 && styles.controlOff]}
            >
              <AppText kind="button" color={theme.colors.onColor}>Add photos to that spot</AppText>
            </Pressable>
            {askDuplicate?.exact ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel="It's a separate plant. Save new" onPress={() => void saveAddedLocation(true)} style={styles.cancel}>
                <AppText kind="button">It's a separate plant. Save new</AppText>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel="Go back and move the pin" onPress={() => {
              setAskDuplicate(null);
              setAddFlow((current) => current ? { ...current, step: "pin", saving: false } : current);
              setMoving(true);
            }} style={styles.cancel}>
              <AppText kind="button">Go back and move the pin</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );

  function askToConfirm(spot: SpotRef | null) {
    if (!spot) return;
    setNotice(null);
    setAskConfirm(spot);
  }

  async function confirmSpot(spot?: SpotRef) {
    const target = spot ?? selected;
    if (!target || !props.userId) return;
    setNotice(null);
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
    const failedConfirm = (code: string) => {
      setNotice({ message: adminErrorCopy(code), retry: () => void confirmSpot(target) });
      AccessibilityInfo.announceForAccessibility(adminErrorCopy(code));
    };
    if (!online) {
      persist(enqueueFieldEdit(queue, item));
      return;
    }
    const deadline = saveDeadline();
    const tokenNow = freshSaveToken(await refreshToken(deadline), props.accessToken);
    if (!tokenNow) {
      failedConfirm(timeLeft(deadline) > 0 ? "could_not_save" : "timeout");
      return;
    }
    let result = await send(item, false, tokenNow, deadline);
    if (!result.ok && result.code === "request_mismatch") {
      result = await send(item, false, freshSaveToken(await refreshToken(deadline), tokenNow) ?? tokenNow, deadline);
    }
    if (!result.ok) {
      failedConfirm(result.code);
      return;
    }
    rememberServer(target.locationId, result.data);
    setChecks((current) => ({ ...current, [target.locationId]: { at: new Date().toISOString(), by: props.checkerName } }));
    AccessibilityInfo.announceForAccessibility(`Spot ${target.number} confirmed`);
    props.onRefreshCatalog();
  }

  async function undoLast() {
    if (!selected || !props.userId) return;
    const pending = mine.find((item) => item.spotId === selected.locationId && item.status !== "saving");
    if (pending && pending.status !== "failed") {
      persist(undoQueuedEdit(queue, { userId: props.userId, spotId: selected.locationId }));
      clearCheck(selected.locationId);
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
    if (!online) {
      persist(enqueueFieldEdit(queue, item));
      return;
    }
    await sendUndo(item, selected);
  }

  /** Online undo. Shows Undoing… while in flight and an error with Try again on failure (VC48-02). */
  async function sendUndo(item: FieldQueueItem, spot: SpotRef) {
    if (undoBusy) return;
    setUndoBusy(true);
    setNotice(null);
    try {
      const deadline = saveDeadline();
      const undoToken = freshSaveToken(await refreshToken(deadline), props.accessToken);
      const result = undoToken ? await send(item, false, undoToken, deadline) : { ok: false as const, code: "could_not_save" };
      if (result.ok) {
        rememberServer(spot.locationId, result.data);
        clearCheck(spot.locationId);
        setToast(null);
        props.onRefreshCatalog();
        AccessibilityInfo.announceForAccessibility(`Move undone. Spot ${spot.number} is back where it was.`);
        return;
      }
      setNotice({ message: undoErrorCopy(result.code), retry: () => void sendUndo(item, spot) });
      AccessibilityInfo.announceForAccessibility(undoErrorCopy(result.code));
    } finally {
      setUndoBusy(false);
    }
  }
});

const holdTimers = new Map<string, ReturnType<typeof setInterval>>();

const styles = StyleSheet.create({
  /** Above the map's "needs internet" card (zIndex 6) so Done, the sheet and Undo stay usable offline. */
  wrap: { ...StyleSheet.absoluteFill, justifyContent: "space-between", zIndex: 20, elevation: 20 },
  movePin: {
    position: "absolute",
    left: "50%",
    top: "50%",
    width: 36,
    height: 36,
    marginLeft: -18,
    marginTop: -18,
    borderRadius: 18,
    borderWidth: 4,
    borderColor: "#A3402A",
    backgroundColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  movePinDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#A3402A" },
  confirmButton: { minHeight: 60, flex: 0, alignSelf: "stretch" },
  noticeBox: { flexWrap: "wrap", marginHorizontal: 0 },
  noticeRetry: { flex: 0, minHeight: 48, paddingHorizontal: theme.space.md },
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
  cloud: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  cloudPuff: { position: "absolute", width: 16, height: 10, borderRadius: 8, backgroundColor: theme.colors.ink, bottom: 3, left: 1 },
  cloudPuffSmall: { position: "absolute", width: 12, height: 12, borderRadius: 6, backgroundColor: theme.colors.ink, top: 2, left: 8 },
  cloudSlash: {
    position: "absolute",
    width: 26,
    height: 2,
    backgroundColor: theme.colors.terracotta,
    transform: [{ rotate: "-35deg" }],
  },
  offline: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
    backgroundColor: theme.colors.sandDeep,
    padding: theme.space.md,
    borderBottomWidth: 2,
    borderColor: theme.colors.ink,
  },
  offlineCopy: { flex: 1 },
  panel: {
    backgroundColor: theme.colors.sand,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  idleScroll: { flexGrow: 0, flexShrink: 1, maxHeight: "45%", backgroundColor: theme.colors.sand },
  addPlant: {
    minHeight: 56,
    borderWidth: 2,
    borderColor: theme.colors.sky,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
  },
  idle: {
    backgroundColor: theme.colors.sand,
    padding: theme.space.md,
    gap: theme.space.sm,
  },
  sheet: { gap: theme.space.sm },
  panelWrap: {
    flexShrink: 1,
    backgroundColor: theme.colors.sand,
    borderTopWidth: 2,
    borderColor: theme.colors.ink,
  },
  addPanel: { maxHeight: "68%", minHeight: 0 },
  panelScroll: { flexGrow: 0, flexShrink: 1 },
  pad: { flexDirection: "row", flexWrap: "nowrap", gap: theme.space.sm },
  cross: { gap: theme.space.sm },
  crossRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: theme.space.sm },
  // Never "Moved 5 / m": the cue beside it wraps instead (vc54 smoke at 2x).
  moved: { flexShrink: 0 },
  moveFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.sm,
    minHeight: 48,
    paddingHorizontal: theme.space.md,
    borderTopWidth: 1,
    borderColor: "#C9B89C",
    backgroundColor: theme.colors.sand,
  },
  moveFooterStacked: { flexDirection: "column", alignItems: "stretch", justifyContent: "flex-start", gap: 0 },
  movedStacked: { minHeight: 48, paddingVertical: 8 },
  moreCueStacked: {
    alignSelf: "stretch",
    minHeight: 48,
    alignItems: "center",
    paddingLeft: 0,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
  },
  moveOffline: { flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  arrowFill: { flex: 1, minWidth: 56, minHeight: 56, paddingHorizontal: theme.space.xs },
  stepLine: { flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  stepsFill: { flex: 1 },
  moreCue: { minHeight: 48, alignItems: "flex-end", justifyContent: "center", paddingVertical: 4, paddingLeft: theme.space.sm, flexShrink: 1 },
  fade: { position: "absolute", left: 0, right: 0, bottom: 0, height: 16 },
  fadeBand: { flex: 1, backgroundColor: theme.colors.sand },
  moreCueText: { fontWeight: "700", color: theme.colors.ink },
  hud: { flex: 1, alignItems: "center", justifyContent: "center" },
  hudSheet: { minHeight: 180 },
  sheetWrap: { flexShrink: 1, backgroundColor: theme.colors.sand, paddingHorizontal: 4 },
  sheetPinned: { marginTop: theme.space.sm },
  sheetButton: {
    minHeight: 60,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.space.sm,
  },
  sheetSky: { backgroundColor: theme.colors.sky },
  sheetPlain: { backgroundColor: theme.colors.surface, borderWidth: 2, borderColor: theme.colors.ink },
  sheetClose: { backgroundColor: "#EADBC2", borderWidth: 0 },
  sheetIcon: { fontSize: 24, lineHeight: 28 },
  waitingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    padding: theme.space.sm,
  },
  crosshair: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  crosshairArm: { position: "absolute", width: 28, height: 2, backgroundColor: theme.colors.ink },
  crosshairArmAcross: { width: 2, height: 28 },
  wasHere: {
    position: "absolute",
    top: "50%",
    left: "50%",
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  /** 2dp white halo outside the ring (VC54 a). */
  wasHereHalo: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: WAS_HERE_RING + 4,
    height: WAS_HERE_RING + 4,
    marginLeft: -(WAS_HERE_RING + 4) / 2,
    marginTop: -(WAS_HERE_RING + 4) / 2,
    borderRadius: (WAS_HERE_RING + 4) / 2,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    backgroundColor: "transparent",
  },
  /** The ring at the old position: 3dp trail red, drawn over the ghosted pin (VC54 a). */
  wasHereRing: {
    width: WAS_HERE_RING,
    height: WAS_HERE_RING,
    borderRadius: WAS_HERE_RING / 2,
    borderWidth: 3,
    borderColor: theme.colors.terracotta,
    backgroundColor: "transparent",
  },
  scaleRow: { position: "absolute", left: theme.space.md, top: theme.space.sm, flexDirection: "row", alignItems: "center", gap: theme.space.sm },
  scaleBar: { height: 4, backgroundColor: theme.colors.ink },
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
  stepEqual: { flex: 1 },
  stepOn: { backgroundColor: theme.colors.ink },
  stepLabel: { alignItems: "center" },
  controlOff: { backgroundColor: "#EADBC2" },
  spinner: { width: 24, height: 24, borderRadius: 12, borderWidth: 3, borderColor: "#CDBFA8", borderTopColor: "#544A42" },
  movingTitle: { fontSize: 18, fontWeight: "700", color: theme.colors.ink },
  actions: {
    flexDirection: "row",
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingBottom: theme.space.md,
    backgroundColor: theme.colors.sand,
  },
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
  saveOff: { backgroundColor: "#EADBC2" },
  saving: { backgroundColor: "#EADBC2", flexDirection: "row", gap: theme.space.sm },
  error: {
    alignSelf: "stretch",
    marginHorizontal: 16,
    marginBottom: theme.space.sm,
    borderWidth: 4,
    borderColor: theme.colors.terracotta,
    backgroundColor: theme.colors.surface,
    padding: theme.space.md,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.space.sm,
  },
  errorText: { flex: 1, flexShrink: 1 },
  saveMove: {
    minHeight: 60,
    borderWidth: 2,
    borderColor: "#A3402A",
    borderRadius: theme.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
  },
  warnIcon: { fontSize: 24, color: theme.colors.terracotta },
  toast: {
    position: "absolute",
    left: theme.space.md,
    right: theme.space.md,
    bottom: 120,
    backgroundColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    flexDirection: "column",
    alignItems: "stretch",
    gap: theme.space.sm,
  },
  toastUndo: {
    minHeight: 56,
    minWidth: 48,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
  },
  gpsLine: { color: theme.colors.ink },
  modal: { flex: 1, backgroundColor: "rgba(31,26,23,0.45)", justifyContent: "center", padding: theme.space.lg },
  dialog: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, padding: theme.space.lg, gap: theme.space.md },
  srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden" },
});
