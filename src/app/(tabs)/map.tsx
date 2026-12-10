import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, findNodeHandle, Platform, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Constants from "expo-constants";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PrivateYardChip } from "@/components/PrivateYardChip";
import { PlantDetailsButton } from "@/components/PlantDetailsButton";
import { PlantFilters } from "@/components/PlantFilters";
import { PlantImage } from "@/components/PlantImage";
import { SavedPlantsNote } from "@/components/SavedPlantsNote";
import { PlantMap } from "@/components/PlantMap";
import { FieldCheckMode, type FieldCheckHandle } from "@/components/FieldCheckMode";
import { SpotSheet } from "@/components/SpotSheet";
import { PlantRow } from "@/components/PlantRow";
import { calloutBody } from "@/components/calloutText";
import { openPlantFromList, pinCardLayer } from "@/components/plantDetails";
import { usePlantListReturn } from "@/components/usePlantListReturn";
import { AppButton, AppText, FavoriteButton } from "@/components/ui";
import type { MapPinInput } from "@/components/mapHtml";
import { colocatedPins } from "@/data/colocatedPins";
import { applyFilters, categoryChipLabel } from "@/data/filters";
import { closestMeters, distanceLabel } from "@/data/distance";
import { shortScientificName } from "@/data/text";
import { sortByDistance } from "@/data/nearby";
import { useCatalog, useFavorites, usePlantFilters, useUserLocation } from "@/state/AppState";
import { setFieldCheckTabsHidden } from "@/state/fieldCheckChrome";
import { useTeamAuth } from "@/state/TeamAuth";
import { centerButtonLineClamp } from "@/components/centerControl";
import { OfflineMapCard, useTryAgain } from "@/components/OfflineMapCard";
import { mapFailureCopy, mapFallbackLayout } from "@/components/mapFallback";
import { TILE_BANNER, tileBannerLayout } from "@/components/mapTiles";
import { offlineWhereState } from "@/components/offlineWhere";
import type { TryAgainResult } from "@/components/mapRetry";
import { readFontScale } from "@/components/fontScale";
import { mapListCardWidth, useListCardTier } from "@/components/useLargeType";
import { browseFadeDuration, FOCUS_WHEN_CONTROLS_HIDE, FOCUS_WHEN_CONTROLS_RETURN } from "@/components/mapSelection";
import { CARD_SCROLL_GUTTER, PLANT_CARD_SETTLE_MS, plantCardMaxHeight, plantCardScrollMax, cardHeaderLayout } from "@/components/plantCard";
import { plantCountPhrase } from "@/components/mapPageScript";
import { fieldCardChrome, fieldStackBottom, fieldTileBannerTop, fieldChipLabel, fieldChromeTop, fieldControlsTop, fieldPinOpacity } from "@/data/fieldCheck";
import { androidZoomShift, listBottomPad, mapChrome, type MapControlBox } from "@/components/safeInset";
import { fieldZoomBox, mapZoomButtonBox } from "@/components/mapZoom";
import { MAP_TOOL_FACE, NORMAL_CONTROLS_RIGHT, fieldCardToolRow, toolButtonWidth, toolRowLayout } from "@/components/toolRow";
import { categoryGlyph, categoryThumb, theme } from "@/theme/theme";
import {
  installPersistentScroll,
  markPersistentScroll,
  PERSISTENT_SCROLL_THUMB,
  PERSISTENT_SCROLL_TRACK,
  persistentScrollStyle,
} from "@/components/persistentScroll";
import { privateYardCardChip, yardNameClearance } from "@/components/privateYardChip";
import { plantShowsPrivateYard, privateYardPinName } from "@/data/yardExactSpotCopy";
import {
  parseSpotParam,
  loggedSpotCount,
  seeAllBanner,
  seeAllTopPadding,
  SHOW_ALL_PLANTS_LABEL,
  spotAccessLabel,
  visibleSpots,
} from "@/data/plantSpots";
import {
  freshSpotOrigin,
  lockSpotOrder,
  mapSpotOrder,
  spotFixAgeMs,
  paintSpotModePins,
  spotBannerCopy,
  spotCameraPadding,
  spotOrderReady,
  spotSelection,
  spotSheetModel,
  type OrderedSpot,
} from "@/data/spotGroups";

function sameControlBoxes(a: MapControlBox[], b: MapControlBox[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((rect, index) => {
    const other = b[index];
    return rect.left === other.left && rect.top === other.top && rect.right === other.right && rect.bottom === other.bottom;
  });
}

export default function MapScreen() {
  const params = useLocalSearchParams<{ saved?: string; plant?: string; fixture?: string; yard?: string; spot?: string; spots?: string }>();
  const savedOnly = params.saved === "1";
  const focusPlant = typeof params.plant === "string" && params.plant ? params.plant : undefined;
  const seeAll = params.spots === "all" && Boolean(focusPlant);
  const routeSpot = seeAll ? null : parseSpotParam(params.spot);
  const fixtureParam = __DEV__ && params.fixture === "colocated";
  const [fixtureOn, setFixtureOn] = useState(fixtureParam);
  const [sawFixtureParam, setSawFixtureParam] = useState(fixtureParam);
  if (fixtureParam && !sawFixtureParam) {
    setSawFixtureParam(true);
    setFixtureOn(true);
  }
  const yardPreview = __DEV__ && params.yard === "1" && Boolean(focusPlant);
  const { scrollRef: listScrollRef, onListLayout, onRowLayout } = usePlantListReturn();
  const catalog = useCatalog();
  const team = useTeamAuth();
  const [fieldOn, setFieldOn] = useState(false);
  const fieldCheck = team.isAdmin && fieldOn;
  const fieldRef = useRef<FieldCheckHandle>(null);
  const [mapView, setMapView] = useState<{ latitude: number; longitude: number } | null>(null);
  const [mapGesture, setMapGesture] = useState(false);
  const [mapZoom, setMapZoom] = useState<number | null>(null);
  const [fieldMoving, setFieldMoving] = useState(false);
  /** The spot being moved: its pin is a 40% ghost under the 'Was here' ring (VC54 a). */
  const [fieldMovingSpot, setFieldMovingSpot] = useState<{ plantId: string; number: number } | null>(null);
  const [movePanel, setMovePanel] = useState(0);
  const [fieldCover, setFieldCover] = useState(0);
  /** A Field check spot card is open (VC53 item 1). */
  const [fieldCardOpen, setFieldCardOpen] = useState(false);
  const [fieldTop, setFieldTop] = useState(0);
  const [fieldBarBottom, setFieldBarBottom] = useState(0);
  const [checkedToday, setCheckedToday] = useState<ReadonlySet<string>>(new Set());
  // Stable, and keeps the same Set when nothing changed, so the pins memo and
  // the page's plants source are not rebuilt in a loop (VC50-02).
  const onCheckedToday = useCallback((ids: readonly string[]) => {
    setCheckedToday((current) => {
      if (current.size === ids.length && ids.every((id) => current.has(id))) return current;
      return new Set(ids);
    });
  }, []);
  const [queuedPins, setQueuedPins] = useState<Record<string, { latitude: number; longitude: number }>>({});
  const [addedPins, setAddedPins] = useState<readonly { plantId: string; number: number; name: string; locationId: string; latitude: number; longitude: number; pending: boolean; waiting: boolean; chip?: string }[]>([]);
  const [fieldOffline, setFieldOffline] = useState(false);
  const [centerRequest, setCenterRequest] = useState<{ latitude: number; longitude: number; token: number } | null>(null);
  /** The spot Field check last asked to centre, so it can be centred again when the stack moves (VC53 item 1). */
  const fieldCenter = useRef<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    setFieldCheckTabsHidden(fieldCheck);
    return () => setFieldCheckTabsHidden(false);
  }, [fieldCheck]);
  useEffect(() => {
    if (fieldCheck) setSelectedId(null);
    const bar = fieldCheck ? theme.colors.sky : theme.colors.sand;
    StatusBar.setBarStyle(fieldCheck ? "light-content" : "dark-content", true);
    StatusBar.setBackgroundColor(bar, true);
    StatusBar.setTranslucent(false);
    if (!fieldCheck) {
      setMovePanel(0);
      setFieldCover(0);
      setFieldTop(0);
      setFieldBarBottom(0);
    }
  }, [fieldCheck]);
  const plants = useMemo(() => {
    const list = catalog.plants;
    if (!yardPreview || !focusPlant) return list;
    return list.map((plant) =>
      plant.id === focusPlant
        ? {
            ...plant,
            locations: plant.locations.map((spot) => ({ ...spot, privateYard: true })),
          }
        : plant,
    );
  }, [catalog.plants, focusPlant, yardPreview]);
  const catalogRefresh = catalog.staging ? (
    <RefreshControl
      refreshing={catalog.refreshing}
      onRefresh={() => void catalog.refresh()}
      tintColor={theme.colors.saguaro}
      colors={[theme.colors.saguaro]}
    />
  ) : undefined;
  const { filters, active } = usePlantFilters();
  const favorites = useFavorites();
  const { location, locationFixedAt, busy, showMe, permission, permissionKnown, phase } = useUserLocation();
  const [selectedId, setSelectedId] = useState<string | null>(seeAll ? null : focusPlant ?? null);
  const [selectedSpot, setSelectedSpot] = useState<number | null>(seeAll ? null : routeSpot);
  const [appliedSpot, setAppliedSpot] = useState<number | null>(seeAll ? null : routeSpot);
  const [spotBannerHeight, setSpotBannerHeight] = useState(0);
  const [spotPick, setSpotPick] = useState<number | null>(null);
  const [spotListOpen, setSpotListOpen] = useState(false);
  const [spotSheetHeight, setSpotSheetHeight] = useState(0);
  const [showList, setShowList] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [focusedPlant, setFocusedPlant] = useState(seeAll ? undefined : focusPlant);
  if (seeAll) {
    if (selectedId) setSelectedId(null);
  } else if (focusPlant && focusPlant !== focusedPlant) {
    setFocusedPlant(focusPlant);
    setSelectedId(focusPlant);
    setSelectedSpot(routeSpot);
    setAppliedSpot(routeSpot);
    setShowList(false);
  }
  if (!seeAll && focusPlant && routeSpot !== appliedSpot) {
    setAppliedSpot(routeSpot);
    setSelectedSpot(routeSpot);
    if (routeSpot) setSelectedId(focusPlant);
  }
  const [clusterIds, setClusterIds] = useState<string[]>([]);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [mapAvailable, setMapAvailable] = useState(true);
  const [mapNetwork, setMapNetwork] = useState(false);
  const [tilesIncomplete, setTilesIncomplete] = useState(false);
  /** Tiles really failed (not just a glyph fetch while offline) (VC52-03). */
  const [tilesFailed, setTilesFailed] = useState(false);
  const [bannerHeight, setBannerHeight] = useState(0);
  const [attemptPhase, setAttemptPhase] = useState<TryAgainResult>("loaded");
  const manualRetry = useTryAgain(mapAvailable ? "loaded" : attemptPhase, () => {
    setAttemptPhase("pending");
    setMapAttempt((attempt) => attempt + 1);
  });
  const [areaHeight, setAreaHeight] = useState(0);
  const [stackBottom, setStackBottom] = useState(0);
  /** Whether the tool row was stacked when stackBottom was measured (VC53 item 1c). */
  const [stackMeasuredStacked, setStackMeasuredStacked] = useState(false);
  const [controlsRight, setControlsRight] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [barHeight, setBarHeight] = useState<number>(theme.size.minTap);
  const [actionsHeight, setActionsHeight] = useState<number>(theme.size.button);
  const [scrollViewport, setScrollViewport] = useState(0);
  const [scrollContent, setScrollContent] = useState(0);
  const [scrollOffset, setScrollOffset] = useState(0);
  const cardScrolls = scrollViewport > 0 && scrollContent > scrollViewport;
  const cardScrollRef = useRef<ScrollView>(null);
  const spotLock = useRef<{ key: string; value: { order: OrderedSpot[]; fromClubhouse: boolean } } | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [browseHidden, setBrowseHidden] = useState(Boolean(focusPlant));
  const [browseOpacity] = useState(() => new Animated.Value(focusPlant ? 0 : 1));
  const centerRef = useRef<View>(null);
  const closeRef = useRef<View>(null);
  const screenRef = useRef<View>(null);
  const controlNodes = useRef<Record<string, View | null>>({});
  const [controlBoxes, setControlBoxes] = useState<MapControlBox[]>([]);
  const sheetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const fontScale = readFontScale();
  const zoom = useMemo(
    () => (fieldCheck ? fieldZoomBox() : mapZoomButtonBox(fontScale, windowSize.width)),
    [fieldCheck, fontScale, windowSize.width],
  );
  const listLabel = showList ? "Hide list" : "Show list";
  const filterLabel = active ? "Filters on" : "Filters";
  const browseTools = toolRowLayout(fontScale, windowSize.width, zoom.columnWidth, [listLabel, filterLabel]);
  // VC53 item 1a: with a spot card open, Show list and Filters share one row.
  const cardTools = fieldCheck && fieldCardOpen ? fieldCardToolRow(fontScale, windowSize.width, zoom.columnWidth) : null;
  const tools = cardTools ?? browseTools;
  const toolLabelScale = cardTools ? cardTools.labelScale : fontScale;
  // VC53 item 1c: under 96dp of map between the stack and the card, hide the
  // three buttons until the card closes. stackBottom is not updated while hidden.
  // A stack measured while the row was stacked is one row too tall for the
  // card's side-by-side row: allow for that until the new layout is measured.
  const hideFieldControls =
    fieldCheck &&
    fieldCardOpen &&
    !fieldMoving &&
    fieldCardChrome({
      screenHeight: areaHeight > 0 ? areaHeight : windowSize.height,
      cardHeight: fieldCover,
      stackBottom: fieldStackBottom({ measured: stackBottom, measuredStacked: stackMeasuredStacked, stacked: tools.stacked }),
    }).hideControls;
  const header = cardHeaderLayout(windowSize.width, fontScale);
  const mapHeight = areaHeight || windowSize.height;
  const cardCap = plantCardMaxHeight(mapHeight);
  const openedPlant = plants.find((plant) => plant.id === selectedId) ?? null;
  const showYard = Boolean(openedPlant && plantShowsPrivateYard(openedPlant.locations));
  const yardChip = showYard
    ? privateYardCardChip({
        fontScale,
        viewportWidth: windowSize.width,
        mapHeight,
        plantName: openedPlant?.commonName ?? "",
      })
    : "full";
  const nameClearance =
    showYard && yardChip === "short"
      ? yardNameClearance({
          fontScale,
          viewportWidth: windowSize.width,
          mapHeight,
          plantName: openedPlant?.commonName ?? "",
        })
      : null;
  const cardLimit = cardCap + (nameClearance?.extra ?? 0);
  const measuredSheet = sheetHeight > 0 && sheetHeight <= mapHeight ? Math.min(sheetHeight, cardLimit) : cardLimit;
  const wherePlant = plants.find((plant) => plant.id === selectedId)?.commonName ?? null;
  const whereOffline = offlineWhereState({ mapAvailable, plantName: wherePlant });
  const sheetCover = seeAll ? spotSheetHeight : selectedId && whereOffline.showPlantCard ? measuredSheet : 0;
  useEffect(() => {
    if (typeof __DEV__ === "undefined" || !__DEV__ || !selectedId) return;
    console.warn("[map]", "card-open " + selectedId);
  }, [selectedId]);
  useEffect(() => {
    return () => {
      if (sheetTimer.current) clearTimeout(sheetTimer.current);
    };
  }, []);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (live) setReduceMotion(Boolean(value));
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      setReduceMotion(Boolean(value));
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  const openedOnce = useRef(false);
  function moveFocus(label: string, node: View | null) {
    if (node) {
      try {
        const handle = findNodeHandle(node);
        if (handle != null) AccessibilityInfo.setAccessibilityFocus(handle);
      } catch {
        // Web has no native node handle. The element focus below covers it.
      }
      const host = node as unknown as { focus?: () => void };
      if (typeof host.focus === "function") host.focus();
    }
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const el = document.querySelector(`[aria-label="${label}"]`);
    if (el instanceof HTMLElement) el.focus();
  }
  useEffect(() => {
    if (!mapAvailable) return;
    const duration = browseFadeDuration(reduceMotion);
    const timers: ReturnType<typeof setTimeout>[] = [];
    let onFocusIn: ((event: Event) => void) | undefined;
    if (selectedId || seeAll) {
      openedOnce.current = true;
      const fade = Animated.timing(browseOpacity, { toValue: 0, duration, useNativeDriver: false });
      fade.start();
      timers.push(setTimeout(() => setBrowseHidden(true), duration));
      const focusClose = () => moveFocus(FOCUS_WHEN_CONTROLS_HIDE, closeRef.current);
      // A pin tap focuses the map iframe after the first timeout, and switching
      // pins does it again. Keep Close unless focus has moved into the card.
      const focusCloseUnlessCard = () => {
        if (Platform.OS === "web" && typeof document !== "undefined") {
          const active = document.activeElement;
          if (active instanceof HTMLElement && active.tagName !== "IFRAME" && active !== document.body) {
            const label = active.getAttribute("aria-label");
            if (label && label !== FOCUS_WHEN_CONTROLS_HIDE) return;
          }
        }
        focusClose();
      };
      [0, 50, 300, 800].forEach((delay) => {
        timers.push(setTimeout(focusCloseUnlessCard, delay));
      });
      if (Platform.OS === "web" && typeof document !== "undefined") {
        onFocusIn = (event: Event) => {
          const target = event.target;
          if (target instanceof HTMLElement && target.tagName === "IFRAME") focusClose();
        };
        document.addEventListener("focusin", onFocusIn, true);
      }
      return () => {
        fade.stop();
        timers.forEach((timer) => clearTimeout(timer));
        if (onFocusIn && typeof document !== "undefined") document.removeEventListener("focusin", onFocusIn, true);
      };
    }
    const show = setTimeout(() => {
      setBrowseHidden(false);
      if (openedOnce.current) {
        timers.push(setTimeout(() => moveFocus(FOCUS_WHEN_CONTROLS_RETURN, centerRef.current), 0));
      }
    }, 0);
    const fade = Animated.timing(browseOpacity, { toValue: 1, duration, useNativeDriver: false });
    fade.start();
    return () => {
      fade.stop();
      clearTimeout(show);
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [browseOpacity, mapAvailable, reduceMotion, seeAll, selectedId]);
  const safeTop = Math.max(insets.top, Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0);
  const chrome = useMemo(() => {
    const base = mapChrome(
      safeTop,
      androidZoomShift({
        platform: Platform.OS,
        dev: typeof __DEV__ !== "undefined" && __DEV__,
        executionEnvironment: Constants.executionEnvironment,
      }),
    );
    const banner = tileBannerLayout({
      safeTop,
      viewportWidth: windowSize.width,
      bannerHeight: tilesIncomplete ? bannerHeight : 0,
      controlsTop: base.titleTop,
      zoomTop: base.zoomTop,
      sheetHeight: sheetCover,
    });
    const toolsTop = hideFieldControls ? 0 : stackBottom > banner.controlsTop ? stackBottom + 8 : base.toolsTop;
    const spotPad = seeAll ? spotBannerHeight : 0;
    return {
      ...base,
      titleTop: banner.controlsTop + spotPad,
      zoomTop: fieldCheck ? fieldControlsTop({ safeTop, fontScale, offline: fieldOffline, tiles: tilesIncomplete, measuredTop: fieldTop }) : banner.zoomTop + spotPad,
      toolsTop,
      sheetHeight: sheetCover,
      fontScale,
      controlsRight: selectedId || seeAll ? 0 : controlsRight || NORMAL_CONTROLS_RIGHT,
      browseControls: selectedId || seeAll ? 0 : 1,
      zoomHeight: zoom.columnHeight,
      zoomButton: zoom.size,
      zoomFont: zoom.fontSize,
      movePanel,
      fieldCover,
      fieldCard: fieldCardOpen ? 1 : 0,
      fieldCheck: fieldCheck ? 1 : 0,
      moveTop: fieldCheck ? fieldTop || fieldChromeTop({ safeTop, fontScale, offline: fieldOffline, tiles: tilesIncomplete }) : 0,
      controlRects: selectedId || seeAll ? [] : controlBoxes,
    };
    // fontScale is a number. The compiler treats it as a dependency that changes later.
    // eslint-disable-next-line react-hooks/preserve-manual-memoization
  }, [bannerHeight, controlBoxes, controlsRight, fieldCardOpen, fieldCheck, fieldCover, hideFieldControls, fieldMoving, fieldOffline, fieldTop, fontScale, movePanel, safeTop, seeAll, selectedId, sheetCover, spotBannerHeight, stackBottom, tilesIncomplete, windowSize.width, zoom]);
  const bannerFrame = tileBannerLayout({
    safeTop,
    viewportWidth: windowSize.width,
    bannerHeight: tilesIncomplete ? bannerHeight : 0,
    controlsTop: chrome.titleTop,
    zoomTop: chrome.zoomTop,
    sheetHeight: sheetCover,
  });
  const listPad = listBottomPad(insets.bottom);
  const mapCard = mapFailureCopy(mapNetwork ? { reason: "offline", nativeOffline: true } : { reason: "other" });
  const fallbackLayout = mapFallbackLayout({
    heading: mapCard.heading,
    body: mapCard.body,
    fontScale,
    viewportWidth: windowSize.width,
    viewportHeight: windowSize.height,
    topInset: chrome.titleTop,
    bottomInset: insets.bottom,
    tabBar: theme.size.tabBar,
  });

  const filtered = useMemo(() => {
    const byFilter = applyFilters(plants, filters);
    if (!savedOnly) return byFilter;
    return byFilter.filter((plant) => favorites.ids.includes(plant.id));
  }, [favorites.ids, filters, plants, savedOnly]);

  const rows = useMemo(() => sortByDistance(filtered, location), [filtered, location]);
  const order = useMemo(() => rows.map(({ plant }) => plant.id), [rows]);
  const seeAllSpots = useMemo(() => {
    if (!seeAll || !focusPlant) return { order: [] as OrderedSpot[], fromClubhouse: true };
    const locations = plants.find((plant) => plant.id === focusPlant)?.locations ?? [];
    const key = `${focusPlant}:${locations.map((spot) => spot.id ?? `${spot.latitude},${spot.longitude}`).join("|")}`;
    const ready = spotOrderReady({ permissionKnown, phase, fix: location });
    if (!ready) return { order: mapSpotOrder(locations, { device: null, fixAgeMs: null }), fromClubhouse: true };
    const fixAgeMs = spotFixAgeMs(locationFixedAt, Date.now());
    const origin = freshSpotOrigin(location, fixAgeMs);
    const next = {
      order: mapSpotOrder(locations, { device: location, fixAgeMs }),
      fromClubhouse: origin == null,
    };
    const locked = lockSpotOrder(spotLock.current, key, next);
    spotLock.current = locked;
    return locked.value;
  }, [focusPlant, location, locationFixedAt, permissionKnown, phase, plants, seeAll]);
  const pins = useMemo<MapPinInput[]>(() => {
    const drawn = filtered.flatMap((plant) =>
      visibleSpots(plant.locations).map((spot, index) => ({
        id: plant.id,
        name: privateYardPinName(plant.commonName, spot.privateYard),
        number: index + 1,
        latitude: (spot.id && queuedPins[spot.id]?.latitude) || spot.latitude,
        longitude: (spot.id && queuedPins[spot.id]?.longitude) || spot.longitude,
        color: theme.colors.saguaro,
        glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
        opacity: fieldPinOpacity({ id: plant.id, number: index + 1 }, fieldMovingSpot),
        numbered: false,
        accessLabel: spotAccessLabel(plant.commonName, index + 1),
        checked: Boolean(spot.id && checkedToday.has(spot.id)),
        chip: fieldChipLabel(privateYardPinName(plant.commonName, spot.privateYard), index + 1),
        waiting: Boolean(spot.id && queuedPins[spot.id]),
        chipShift: 0,
      })),
    );
    for (const extra of addedPins) {
      const already = drawn.some((pin) => pin.id === extra.plantId && Math.abs(pin.latitude - extra.latitude) < 0.00001 && Math.abs(pin.longitude - extra.longitude) < 0.00001);
      if (already) continue;
      drawn.push({
        id: extra.plantId,
        name: extra.name,
        number: extra.number,
        latitude: extra.latitude,
        longitude: extra.longitude,
        color: theme.colors.saguaro,
        glyph: "🌿",
        opacity: 1,
        numbered: false,
        accessLabel: extra.chip ? `${extra.name}, ${extra.chip}` : extra.name,
        checked: false,
        chip: extra.chip ? `${extra.name} · ${extra.chip}` : extra.name,
        waiting: extra.waiting,
        chipShift: 0,
      });
    }
    const seen = new Map<string, number>();
    for (const pin of drawn) {
      const key = `${pin.latitude.toFixed(5)},${pin.longitude.toFixed(5)}`;
      const shift = seen.get(key) ?? 0;
      pin.chipShift = shift > 2 ? 2 : shift;
      seen.set(key, shift + 1);
    }
    if (__DEV__ && fixtureOn) {
      const source = drawn.length >= 3 ? drawn : plants.flatMap((plant) =>
        visibleSpots(plant.locations).slice(0, 1).map((spot, index) => ({
          id: plant.id,
          name: privateYardPinName(plant.commonName, spot.privateYard),
          number: index + 1,
          latitude: spot.latitude,
          longitude: spot.longitude,
          color: theme.colors.saguaro,
          glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
          opacity: 1,
          numbered: false,
          accessLabel: spotAccessLabel(plant.commonName, index + 1),
        })),
      );
      return colocatedPins(source);
    }
    if (seeAll && focusPlant) {
      const spotPlant = plants.find((plant) => plant.id === focusPlant);
      return paintSpotModePins({
        pins: drawn,
        plantId: focusPlant,
        plantName: spotPlant?.commonName ?? "plant",
        ordered: seeAllSpots.order,
        selected: spotPick,
        fromClubhouse: seeAllSpots.fromClubhouse,
      });
    }
    return drawn;
  }, [addedPins, checkedToday, fieldMovingSpot, filtered, fixtureOn, focusPlant, plants, queuedPins, seeAll, seeAllSpots, spotPick]);
  const clusterPlants = clusterIds
    .map((id) => plants.find((plant) => plant.id === id))
    .filter((plant): plant is (typeof plants)[number] => Boolean(plant));
  const listCardWidth = mapListCardWidth(windowSize.width);
  const listTier = useListCardTier(
    rows.map(({ plant }) => plant.commonName),
    { cardWidth: listCardWidth },
  );
  const clusterTier = useListCardTier(
    clusterPlants.map((plant) => plant.commonName),
    { cardWidth: listCardWidth, thumb: 40 },
  );
  const selected = openedPlant;
  const selectedMeters =
    selected && location ? closestMeters(location, selected.locations) : undefined;
  const bodyScrollMax =
    cardLimit > 0
      ? plantCardScrollMax(
          cardLimit,
          showYard ? barHeight + actionsHeight : barHeight,
          theme.space.md,
          yardChip === "short" ? theme.space.sm * 2 : theme.space.sm,
        )
      : 0;
  const thumbHeight = Math.max(24, Math.round((scrollViewport / Math.max(scrollContent, 1)) * scrollViewport));
  const thumbRoom = Math.max(0, scrollViewport - thumbHeight);
  const thumbTop = Math.round((scrollOffset / Math.max(1, scrollContent - scrollViewport)) * thumbRoom);
  useEffect(() => {
    installPersistentScroll();
    markPersistentScroll(cardScrollRef.current, cardScrolls);
    if (!cardScrolls) return;
    cardScrollRef.current?.flashScrollIndicators?.();
  }, [cardScrolls, selectedId]);

  function onAreaLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next > 0 && next !== areaHeight) setAreaHeight(next);
  }

  function onControlsLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.y + event.nativeEvent.layout.height);
    // While hidden the stack is empty; keep the last real bottom so the gap check is stable (VC53 item 1c).
    if (!hideFieldControls) {
      // The stack changed under an open spot card (say, the row went side by
      // side): centre the spot again once the new padding is sent. PlantMap
      // sends the chrome before the centre request in the same commit.
      if (fieldCheck && fieldCardOpen && !fieldMoving && fieldCenter.current && next !== stackBottom) {
        setCenterRequest((current) => ({ ...fieldCenter.current!, token: (current?.token ?? 0) + 1 }));
      }
      setStackBottom((current) => (current === next ? current : next));
      setStackMeasuredStacked(tools.stacked);
    }
    // Center on me may be wider at large text; its own box is in the control boxes the page avoids.
    const edge = Math.round(event.nativeEvent.layout.x + tools.panelWidth);
    setControlsRight((current) => (current === edge ? current : edge));
    syncControlBoxes();
  }

  function tabBarOverlap(): MapControlBox | null {
    if (Platform.OS !== "web" || typeof document === "undefined") return null;
    const bar = document.querySelector('[aria-label="Sections"]');
    const screen = screenRef.current as unknown as HTMLElement | null;
    if (!(bar instanceof HTMLElement) || !screen || typeof screen.getBoundingClientRect !== "function") return null;
    const origin = screen.getBoundingClientRect();
    const box = bar.getBoundingClientRect();
    const top = box.top - origin.top;
    const bottom = box.bottom - origin.top;
    if (!(top < origin.height) || !(bottom > 0)) return null;
    return {
      left: Math.round(box.left - origin.left),
      top: Math.round(top),
      right: Math.round(box.right - origin.left),
      bottom: Math.round(bottom),
    };
  }

  const syncControlBoxes = useCallback(() => {
    const screen = screenRef.current;
    if (!screen?.measureInWindow) return;
    const entries = Object.entries(controlNodes.current).filter((entry): entry is [string, View] => Boolean(entry[1]));
    screen.measureInWindow((sx, sy) => {
      const next: MapControlBox[] = [];
      let pending = entries.length;
      const finish = () => {
        pending -= 1;
        if (pending > 0) return;
        const bar = tabBarOverlap();
        if (bar) next.push(bar);
        next.sort((a, b) => a.top - b.top || a.left - b.left);
        setControlBoxes((current) => (sameControlBoxes(current, next) ? current : next));
      };
      if (!entries.length) {
        pending = 1;
        finish();
        return;
      }
      entries.forEach(([, node]) => {
        node.measureInWindow((x, y, width, height) => {
          if (width > 0 && height > 0) {
            next.push({
              left: Math.round(x - sx),
              top: Math.round(y - sy),
              right: Math.round(x - sx + width),
              bottom: Math.round(y - sy + height),
            });
          }
          finish();
        });
      });
    });
  }, []);

  const bindCenter = useCallback((node: View | null) => {
    centerRef.current = node;
    controlNodes.current.center = node;
  }, []);
  const bindList = useCallback((node: View | null) => {
    controlNodes.current.list = node;
  }, []);
  const bindFilters = useCallback((node: View | null) => {
    controlNodes.current.filters = node;
  }, []);
  const bindFixture = useCallback((node: View | null) => {
    controlNodes.current.fixture = node;
  }, []);
  const bindPanel = useCallback((node: View | null) => {
    controlNodes.current.panel = node;
  }, []);
  const bindListSheet = useCallback((node: View | null) => {
    controlNodes.current.listSheet = node;
  }, []);
  const bindClusterSheet = useCallback((node: View | null) => {
    controlNodes.current.clusterSheet = node;
  }, []);

  useEffect(() => {
    syncControlBoxes();
  }, [areaHeight, browseHidden, clusterIds.length, fixtureOn, fontScale, selectedId, showFilters, showList, syncControlBoxes]);

  function onSheetLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (sheetTimer.current) clearTimeout(sheetTimer.current);
    sheetTimer.current = setTimeout(() => {
      setSheetHeight((current) => (current === next ? current : next));
    }, PLANT_CARD_SETTLE_MS);
  }

  return (
    <View ref={screenRef} style={styles.screen} onLayout={onAreaLayout} role="main" accessibilityLabel="Map">
      <StatusBar barStyle={fieldCheck ? "light-content" : "dark-content"} backgroundColor={fieldCheck ? theme.colors.sky : theme.colors.sand} />
      <View pointerEvents="none" style={[styles.statusFill, { height: safeTop, backgroundColor: fieldCheck ? theme.colors.sky : theme.colors.sand }]} />
      <AppText kind="title1" accessibilityRole="header" style={styles.srOnly}>
        Map
      </AppText>
      <PlantMap
        key={mapAttempt}
        pins={pins}
        userLocation={seeAll && permission !== "granted" ? null : location}
        chrome={chrome}
        announceList
        focusId={seeAll ? null : focusPlant}
        focusSpot={seeAll ? null : selectedSpot}
        spotSetId={seeAll ? focusPlant ?? null : null}
        spotSetPaddingTop={seeAll ? spotCameraPadding(seeAllTopPadding(spotBannerHeight), spotSheetHeight).top : 0}
        spotSetPaddingBottom={seeAll ? spotCameraPadding(seeAllTopPadding(spotBannerHeight), spotSheetHeight).bottom : 0}
        spotFocus={
          seeAll && spotPick
            ? (() => {
                const spot = seeAllSpots.order.find((item) => item.number === spotPick);
                return spot ? { longitude: spot.longitude, latitude: spot.latitude } : null;
              })()
            : null
        }
        reduceMotion={reduceMotion}
        fieldCheck={fieldCheck}
        centerRequest={centerRequest}
        centerPadded={fieldMoving || movePanel > 0}
        onView={fieldCheck ? (point) => {
          setMapGesture(point.gesture === true);
          setMapView({ latitude: point.latitude, longitude: point.longitude });
          if (typeof point.zoom === "number") setMapZoom(point.zoom);
        } : undefined}
        onPinHold={(id, spot) => fieldRef.current?.startMove(id, spot ?? 1)}
        onSelect={(id, spot) => {
          if (fieldCheck) {
            fieldRef.current?.selectSpot(id, spot ?? 1);
            return;
          }
          if (seeAll) {
            if (id === focusPlant && spot) {
              const next = spotSelection(spot);
              setSpotListOpen(next.listOpen);
              setSpotPick(next.spot);
              AccessibilityInfo.announceForAccessibility(next.announcement);
            }
            return;
          }
          setClusterIds([]);
          setSelectedSpot(spot ?? null);
          setSelectedId(id);
        }}
        onCluster={(ids, spots) => {
          // Field check covers the plant list sheet, so it lists the spots itself (VC49-01).
          if (fieldCheck) {
            fieldRef.current?.showGroup((spots ?? ids.map((id) => ({ id, number: 1 }))).map((spot) => ({ plantId: spot.id, number: spot.number })));
            return;
          }
          setShowList(false);
          setShowFilters(false);
          setClusterIds(ids);
        }}
        selectedId={selectedId}
        height={areaHeight || 480}
        fallbackMode="parent"
        onAvailability={(available, detail) => {
          setMapAvailable(available);
          setMapNetwork(Boolean(detail?.network));
          setAttemptPhase(available ? "loaded" : "failed");
          if (!available) setTilesIncomplete(false);
        }}
        onTiles={(incomplete, failed) => {
          setTilesIncomplete(incomplete);
          setTilesFailed(incomplete && failed !== false);
        }}
        onShowList={() => setShowList(true)}
        onSpotList={() => {
          setSpotPick(null);
          setSpotListOpen(true);
        }}
      />
      {seeAll && focusPlant ? (
        <View
          onLayout={(event) => {
            const next = Math.ceil(event.nativeEvent.layout.height);
            setSpotBannerHeight((current) => (current === next ? current : next));
          }}
          style={[styles.spotBanner, { paddingTop: safeTop + theme.space.sm }]}
        >
          <AppText kind="title3" accessibilityRole="header">
            {spotPick
              ? spotBannerCopy(
                  loggedSpotCount(plants.find((plant) => plant.id === focusPlant)?.locations),
                  plants.find((plant) => plant.id === focusPlant)?.commonName ?? "plant",
                  spotPick,
                )
              : seeAllBanner(
                  loggedSpotCount(plants.find((plant) => plant.id === focusPlant)?.locations),
                  plants.find((plant) => plant.id === focusPlant)?.commonName ?? "plant",
                )}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SHOW_ALL_PLANTS_LABEL}
            onPress={() => {
              setSpotPick(null);
              setSpotListOpen(false);
              router.setParams({ plant: "", spot: "", spots: "" });
            }}
            style={styles.showAllPlants}
          >
            <AppText kind="button" color={theme.colors.onColor} style={[styles.unbroken, { hyphens: "none" } as unknown as { textAlign: "center" }]}>
              {SHOW_ALL_PLANTS_LABEL}
            </AppText>
          </Pressable>
        </View>
      ) : null}
      {seeAll && focusPlant && mapAvailable ? (
        <View style={styles.spotSheetWrap}>
          <SpotSheet
            model={(() => {
              const spotPlant = plants.find((plant) => plant.id === focusPlant);
              const ordered = seeAllSpots.order;
              const photoCounts: Record<number, number> = {};
              for (const spot of ordered) {
                photoCounts[spot.number] = (spotPlant?.photos ?? []).filter((photo) => photo.locationId === spot.id).length;
              }
              return spotSheetModel({
                plantName: spotPlant?.commonName ?? "plant",
                spots: ordered,
                selected: spotPick,
                listOpen: spotListOpen,
                fontScale,
                photoCounts,
                fromClubhouse: seeAllSpots.fromClubhouse,
              });
            })()}
            onGo={(spot) => {
              const next = spotSelection(spot);
              setSpotListOpen(next.listOpen);
              setSpotPick(next.spot);
              AccessibilityInfo.announceForAccessibility(next.announcement);
            }}
            onOpen={(spot) => openPlantFromList(focusPlant, [focusPlant], "map", spot)}
            onList={() => setSpotListOpen(true)}
            onPick={setSpotPick}
            onAll={() => {
              setSpotPick(null);
              setSpotListOpen(false);
            }}
            onLayout={(event) => {
              const next = Math.ceil(event.nativeEvent.layout.height);
              setSpotSheetHeight((current) => (current === next ? current : next));
            }}
          />
        </View>
      ) : null}
      {mapAvailable ? null : (
        <View
          style={[
            styles.failureWrap,
            {
              paddingTop: chrome.titleTop,
              justifyContent: fallbackLayout.centered ? "center" : "flex-start",
            },
          ]}
          pointerEvents="box-none"
        >
          <OfflineMapCard
            scroll={fallbackLayout.scroll}
            heading={whereOffline.heading ?? mapCard.heading}
            body={mapCard.body}
            tryLabel={manualRetry.label}
            tryBusy={manualRetry.busy}
            announcement={manualRetry.announcement}
            onShowList={() => setShowList(true)}
            onTryAgain={manualRetry.press}
          />
        </View>
      )}
      {mapAvailable ? (
      <Animated.View
        style={[styles.controls, { top: fieldCheck ? fieldControlsTop({ safeTop, fontScale, offline: fieldOffline, tiles: tilesIncomplete, measuredTop: fieldTop }) : chrome.titleTop, width: tools.centerWidth, opacity: browseOpacity }]}
        pointerEvents={selectedId ? "none" : "box-none"}
        accessibilityElementsHidden={Boolean(selectedId)}
        importantForAccessibility={selectedId ? "no-hide-descendants" : "auto"}
        onLayout={onControlsLayout}
      >
        {browseHidden || hideFieldControls ? null : (
        <>
        {team.isAdmin && !fieldCheck ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Field check"
            onPress={() => {
              setShowList(false);
              setShowFilters(false);
              setClusterIds([]);
              setFieldOn(true);
            }}
            style={styles.fieldCheck}
          >
            <AppText kind="button" color={theme.colors.onColor}>📋 Field check</AppText>
          </Pressable>
        ) : null}
        {fieldMoving ? null : (
        <AppButton
          label={busy ? "Finding you…" : "Center on me"}
          onPress={() => void showMe()}
          disabled={busy}
          tone="primary"
          accessibilityLabel={FOCUS_WHEN_CONTROLS_RETURN}
          numberOfLines={centerButtonLineClamp(fontScale)}
          buttonRef={bindCenter}
          style={styles.center}
        />
        )}
        {fieldMoving ? null : (
        <View key={tools.stacked ? "tools-stacked" : "tools-row"} style={[styles.toolRow, { width: tools.panelWidth }]}>
          <Pressable
            ref={bindList}
            onLayout={syncControlBoxes}
            accessibilityRole="button"
            accessibilityLabel={
              showList
                ? "Hide plant list"
                : "Show list of plants on the map. Lists every plant so you can hear each one."
            }
            accessibilityHint="Lists every plant. This is how a screen reader reaches each plant."
            accessibilityState={{ expanded: showList }}
            aria-expanded={showList}
            onPress={() => setShowList((value) => !value)}
            style={[
              styles.tool,
              {
                minWidth: toolButtonWidth(listLabel, toolLabelScale),
                flexBasis: tools.stacked ? "100%" : 0,
                flexShrink: 0,
              },
            ]}
          >
            <AppText kind="button" color={theme.colors.saguaro} style={styles.toolLabel} maxFontSizeMultiplier={cardTools ? cardTools.labelScale : undefined}>
              {listLabel}
            </AppText>
          </Pressable>
          <Pressable
            ref={bindFilters}
            onLayout={syncControlBoxes}
            accessibilityRole="button"
            accessibilityLabel={active ? "Filters on" : "Filters"}
            onPress={() => setShowFilters((value) => !value)}
            style={[
              styles.tool,
              {
                minWidth: toolButtonWidth(filterLabel, toolLabelScale),
                flexBasis: tools.stacked ? "100%" : 0,
                flexShrink: 0,
              },
            ]}
          >
            <AppText kind="button" color={theme.colors.saguaro} style={styles.toolLabel} maxFontSizeMultiplier={cardTools ? cardTools.labelScale : undefined}>
              {filterLabel}
            </AppText>
          </Pressable>
        </View>
        )}
        </>
        )}
      </Animated.View>
      ) : null}
      {mapAvailable && __DEV__ ? (
        <Pressable
          ref={bindFixture}
          onLayout={syncControlBoxes}
          accessibilityRole="button"
          accessibilityLabel={fixtureOn ? "Hide the test cluster" : "Load three plants on one spot"}
          onPress={() => setFixtureOn((value) => !value)}
          style={styles.fixture}
        >
          <AppText kind="button" color={theme.colors.saguaro}>
            {fixtureOn ? "Hide test cluster" : "Test cluster"}
          </AppText>
        </Pressable>
      ) : null}
      {mapAvailable && showFilters && !fieldMoving ? (
        <View ref={bindPanel} onLayout={syncControlBoxes} style={[styles.panel, { top: chrome.toolsTop + chrome.toolsHeight + 8 }]}>
          <PlantFilters plants={plants} />
          {savedOnly ? (
            <AppButton label="Show every plant" href="/map" tone="text" />
          ) : null}
        </View>
      ) : null}
      {showList && !fieldMoving ? (
        <View ref={bindListSheet} onLayout={syncControlBoxes} style={styles.listSheet} accessibilityViewIsModal collapsable={false} needsOffscreenAlphaCompositing>
          <View style={styles.listHeader}>
            <AppText kind="title3" accessibilityRole="header">
              Plants on the map
            </AppText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close plant list"
              onPress={() => setShowList(false)}
              style={styles.close}
            >
              <AppText kind="button">Close</AppText>
            </Pressable>
          </View>
          <ScrollView
            ref={listScrollRef}
            refreshControl={catalogRefresh}
            style={styles.listScroll}
            contentContainerStyle={[styles.listContent, { paddingBottom: listPad }]}
          >
            {!catalog.ready ? (
              <AppText>Loading plants…</AppText>
            ) : rows.length === 0 ? (
              <AppText>No plants match.</AppText>
            ) : (
              <View onLayout={onListLayout} style={styles.listGap}>
                {rows.map(({ plant, meters }) => (
                  <PlantRow
                    key={plant.id}
                    plant={plant}
                    meters={meters}
                    tier={listTier}
                    onLayout={onRowLayout(plant.id)}
                    onOpen={() => openPlantFromList(plant.id, order, "map")}
                  />
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      ) : null}
      {clusterPlants.length > 0 ? (
        <View ref={bindClusterSheet} onLayout={syncControlBoxes} style={styles.listSheet} accessibilityViewIsModal collapsable={false} needsOffscreenAlphaCompositing>
          <View style={styles.listHeader}>
            <View style={styles.grow}>
              <AppText kind="title3" accessibilityRole="header">
                {plantCountPhrase(clusterPlants.length)} at this spot
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close plant list"
              onPress={() => setClusterIds([])}
              style={styles.close}
            >
              <AppText kind="button">Close</AppText>
            </Pressable>
          </View>
          <ScrollView
            refreshControl={catalogRefresh}
            style={styles.listScroll}
            contentContainerStyle={[styles.listContent, { paddingBottom: listPad }]}
          >
            {clusterPlants.map((plant) => (
              <PlantRow
                key={plant.id}
                plant={plant}
                compact={clusterTier === "A"}
                tier={clusterTier}
                meters={location ? closestMeters(location, plant.locations) : undefined}
                onPress={() => {
                  setClusterIds([]);
                  setSelectedSpot(null);
                  setSelectedId(plant.id);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {mapAvailable && tilesIncomplete && !(fieldCheck && fieldOffline) ? (
        <View
          pointerEvents="none"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.height);
            setBannerHeight((current) => (current === next ? current : next));
          }}
          style={[styles.tileBanner, { top: fieldCheck ? fieldTileBannerTop({ safeTop, fontScale, measuredBarBottom: fieldBarBottom }) : bannerFrame.top, left: bannerFrame.left, right: bannerFrame.right }]}
        >
          <AppText kind="body" color={theme.colors.ink}>
            {TILE_BANNER}
          </AppText>
        </View>
      ) : null}
      {selected && whereOffline.showPlantCard && !fieldCheck ? (
        <View
          style={[styles.sheet, { maxHeight: Math.min(mapHeight, cardLimit) }]}
          collapsable={false}
          needsOffscreenAlphaCompositing
          onLayout={onSheetLayout}
        >
          {showYard ? (
            <View
              style={styles.yardCloseRow}
              onLayout={(event) => {
                const next = Math.round(event.nativeEvent.layout.height);
                setBarHeight((current) => (current === next ? current : next));
              }}
            >
              {yardChip === "short" ? <PrivateYardChip text="short" compact /> : null}
              <Pressable
                ref={closeRef}
                accessibilityRole="button"
                accessibilityLabel={FOCUS_WHEN_CONTROLS_HIDE}
                onPress={() => {
                  setSelectedSpot(null);
                  setSelectedId(null);
                }}
                style={[styles.cardClose, styles.yardCloseButton]}
              >
                <AppText kind="button" color={theme.colors.ink}>
                  ✕ Close
                </AppText>
              </Pressable>
            </View>
          ) : (
            <View
              style={header.stacked ? styles.stackedName : styles.identityRow}
              onLayout={(event) => {
                if (header.stacked) return;
                const next = Math.round(event.nativeEvent.layout.height);
                setBarHeight((current) => (current === next ? current : next));
              }}
            >
              {header.stacked ? null : (
                <View
                  style={[
                    styles.sheetThumb,
                    { backgroundColor: categoryThumb[selected.category ?? ""] ?? theme.colors.sandDeep },
                  ]}
                >
                  {selected.photos[0] ? (
                    <PlantImage
                      file={selected.photos[0].file}
                      remoteUri={selected.photos[0].remoteUri}
                      thumb
                      width={72}
                      height={72}
                      label={selected.photos[0].caption}
                    />
                  ) : null}
                </View>
              )}
              {header.stacked ? null : (
                <View style={styles.sheetCopy}>
                  <AppText kind="title3">{selected.commonName}</AppText>
                  {selected.scientificName ? (
                    <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
                      {shortScientificName(selected.scientificName)}
                    </AppText>
                  ) : null}
                  <AppText kind="caption" color={theme.colors.sky}>
                    {selectedMeters === undefined
                      ? "📍 Turn on location to see distance"
                      : `📍 ${distanceLabel(selectedMeters)}`}
                    {selected.category ? ` · ${categoryChipLabel(selected.category)}` : ""}
                  </AppText>
                </View>
              )}
              <Pressable
                ref={closeRef}
                accessibilityRole="button"
                accessibilityLabel={FOCUS_WHEN_CONTROLS_HIDE}
                onPress={() => {
                  setSelectedSpot(null);
                  setSelectedId(null);
                }}
                onLayout={(event) => {
                  if (!header.stacked) return;
                  const next = Math.round(event.nativeEvent.layout.height);
                  setBarHeight((current) => (current === next ? current : next));
                }}
                style={[styles.cardClose, header.stacked ? styles.cardCloseFull : null]}
              >
                <AppText kind="button" color={theme.colors.ink}>
                  ✕ Close
                </AppText>
              </Pressable>
            </View>
          )}
          <View style={styles.cardScrollWrap}>
          <ScrollView
            ref={cardScrollRef}
            persistentScrollbar={cardScrolls}
            scrollEventThrottle={16}
            onScroll={(event) => {
              const next = Math.round(event.nativeEvent.contentOffset.y);
              setScrollOffset((current) => (current === next ? current : next));
            }}
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.height);
              setScrollViewport((current) => (current === next ? current : next));
            }}
            onContentSizeChange={(_width, height) => {
              const next = Math.round(height);
              setScrollContent((current) => (current === next ? current : next));
            }}
            style={[
              styles.sheetScroll,
              bodyScrollMax > 0 ? { maxHeight: bodyScrollMax } : null,
              cardScrolls ? persistentScrollStyle : null,
            ]}
            contentContainerStyle={[styles.sheetScrollContent, { paddingRight: CARD_SCROLL_GUTTER }]}
          >
            {showYard ? (
              header.stacked ? (
                <View style={styles.stackedName}>
                  <AppText kind="title3">{selected.commonName}</AppText>
                  {yardChip === "full" ? <PrivateYardChip /> : null}
                  <View style={styles.yardIdentity}>
                    <View
                      style={[
                        styles.sheetThumb,
                        { backgroundColor: categoryThumb[selected.category ?? ""] ?? theme.colors.sandDeep },
                      ]}
                    >
                      {selected.photos[0] ? (
                    <PlantImage
                      file={selected.photos[0].file}
                      remoteUri={selected.photos[0].remoteUri}
                      thumb
                      width={72}
                      height={72}
                      label={selected.photos[0].caption}
                    />
                      ) : null}
                    </View>
                    <View style={styles.yardCopy}>
                      {selected.scientificName ? (
                        <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
                          {shortScientificName(selected.scientificName)}
                        </AppText>
                      ) : null}
                      <AppText kind="caption" color={theme.colors.sky}>
                        {selectedMeters === undefined
                          ? "📍 Turn on location to see distance"
                          : `📍 ${distanceLabel(selectedMeters)}`}
                        {selected.category ? ` · ${categoryChipLabel(selected.category)}` : ""}
                      </AppText>
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.yardIdentity}>
                <View
                  style={[
                    styles.sheetThumb,
                    { backgroundColor: categoryThumb[selected.category ?? ""] ?? theme.colors.sandDeep },
                  ]}
                >
                  {selected.photos[0] ? (
                    <PlantImage
                      file={selected.photos[0].file}
                      remoteUri={selected.photos[0].remoteUri}
                      thumb
                      width={72}
                      height={72}
                      label={selected.photos[0].caption}
                    />
                  ) : null}
                </View>
                <View style={styles.yardCopy}>
                  <AppText kind="title3">{selected.commonName}</AppText>
                  {yardChip === "full" ? <PrivateYardChip /> : null}
                  {selected.scientificName ? (
                    <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
                      {shortScientificName(selected.scientificName)}
                    </AppText>
                  ) : null}
                  <AppText kind="caption" color={theme.colors.sky}>
                    {selectedMeters === undefined
                      ? "📍 Turn on location to see distance"
                      : `📍 ${distanceLabel(selectedMeters)}`}
                    {selected.category ? ` · ${categoryChipLabel(selected.category)}` : ""}
                  </AppText>
                </View>
              </View>
              )
            ) : header.stacked ? (
              <View style={styles.stackedName}>
                <AppText kind="title3">{selected.commonName}</AppText>
                {selected.scientificName ? (
                  <AppText kind="caption" color={theme.colors.inkMuted} style={styles.italic}>
                    {shortScientificName(selected.scientificName)}
                  </AppText>
                ) : null}
                <View
                  style={[
                    styles.sheetThumb,
                    { backgroundColor: categoryThumb[selected.category ?? ""] ?? theme.colors.sandDeep },
                  ]}
                >
                  {selected.photos[0] ? (
                    <PlantImage
                      file={selected.photos[0].file}
                      remoteUri={selected.photos[0].remoteUri}
                      thumb
                      width={72}
                      height={72}
                      label={selected.photos[0].caption}
                    />
                  ) : null}
                </View>
                <AppText kind="caption" color={theme.colors.sky}>
                  {selectedMeters === undefined
                    ? "📍 Turn on location to see distance"
                    : `📍 ${distanceLabel(selectedMeters)}`}
                  {selected.category ? ` · ${categoryChipLabel(selected.category)}` : ""}
                </AppText>
              </View>
            ) : null}
            {selected.summary ? <AppText>{selected.summary}</AppText> : null}
            {selected.caution ? (
              <View
                accessibilityRole="alert"
                accessibilityLabel={`${selected.caution.level === "danger" ? "DANGER" : "CAUTION"}. ${calloutBody(selected.caution.summary)}`}
                style={[styles.cardCallout, selected.caution.level === "danger" ? styles.cardDanger : styles.cardCaution]}
              >
                <AppText style={[styles.cardCalloutLabel, selected.caution.level === "danger" ? styles.cardDangerLabel : styles.cardCautionLabel]}>
                  {selected.caution.level === "danger" ? "⚠️ DANGER" : "⚠️ CAUTION"}
                </AppText>
                <AppText>{calloutBody(selected.caution.summary)}</AppText>
              </View>
            ) : null}
            {showYard ? null : (
              <View style={styles.sheetButtons}>
                <View style={styles.grow}>
                  <PlantDetailsButton id={selected.id} name={selected.commonName} ids={order} spot={selectedSpot} />
                </View>
                <FavoriteButton
                  saved={favorites.isSaved(selected.id)}
                  plantName={selected.commonName}
                  onPress={() => favorites.toggle(selected.id)}
                />
              </View>
            )}
          </ScrollView>
          {cardScrolls ? (
            <View pointerEvents="none" style={styles.cardScrollTrack}>
              <View style={[styles.cardScrollThumb, { height: thumbHeight, top: thumbTop }]} />
            </View>
          ) : null}
          </View>
          {showYard ? (
            <View
              style={styles.sheetButtons}
              onLayout={(event) => {
                const next = Math.round(event.nativeEvent.layout.height);
                setActionsHeight((current) => (current === next ? current : next));
              }}
            >
              <View style={styles.grow}>
                <PlantDetailsButton id={selected.id} name={selected.commonName} ids={order} spot={selectedSpot} />
              </View>
              <FavoriteButton
                saved={favorites.isSaved(selected.id)}
                plantName={selected.commonName}
                onPress={() => favorites.toggle(selected.id)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {catalog.savedNote ? (
        <View
          pointerEvents="none"
          style={[
            styles.savedNote,
            { bottom: (selectedId ? sheetHeight : 0) + 52 + Math.max(insets.bottom, 0) },
          ]}
        >
          <SavedPlantsNote />
        </View>
      ) : null}
      {fieldCheck ? (
        <FieldCheckMode
          ref={fieldRef}
          plants={plants}
          userId={team.userId}
          accessToken={team.accessToken}
          checkerName={team.displayName ?? "Eric"}
          fontScale={fontScale}
          safeTop={safeTop}
          mapCenter={mapView}
          mapGesture={mapGesture}
          mapZoom={mapZoom}
          tileBanner={mapAvailable && tilesIncomplete && !fieldOffline ? bannerHeight : 0}
          tilesMissing={mapAvailable && tilesIncomplete && tilesFailed}
          safeBottom={insets.bottom}
          onCardOpen={setFieldCardOpen}
          onMoveChange={setFieldMoving}
          onMovingSpot={setFieldMovingSpot}
          zoomBox={{ left: windowSize.width - 8 - zoom.columnWidth, top: chrome.zoomTop, width: zoom.columnWidth, height: zoom.columnHeight }}
          onPanelHeight={setMovePanel}
          onCoverHeight={setFieldCover}
          onTopHeight={setFieldTop}
          onBarBottom={setFieldBarBottom}
          onCheckedToday={onCheckedToday}
          onAddedPins={setAddedPins}
          onQueued={(items) => {
            setQueuedPins((current) => {
              const next: Record<string, { latitude: number; longitude: number }> = {};
              for (const item of items) next[item.spotId] = { latitude: item.latitude, longitude: item.longitude };
              const keys = Object.keys(next);
              const same = keys.length === Object.keys(current).length && keys.every((id) => current[id]?.latitude === next[id].latitude && current[id]?.longitude === next[id].longitude);
              return same ? current : next;
            });
          }}
          onOfflineChange={setFieldOffline}
          refreshAccessToken={team.refreshAccessToken}
          onCenter={(latitude, longitude) => {
            fieldCenter.current = { latitude, longitude };
            setCenterRequest({ latitude, longitude, token: Date.now() });
          }}
          onClose={() => setFieldOn(false)}
          onRefreshCatalog={() => void catalog.refresh()}
        />
      ) : null}
      {fieldCheck ? <View pointerEvents="none" style={styles.modeFrame} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  statusFill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: theme.colors.sky,
    zIndex: 40,
  },
  modeFrame: {
    ...StyleSheet.absoluteFill,
    borderWidth: 4,
    borderColor: theme.colors.sky,
    zIndex: 30,
  },
  fieldCheck: {
    minHeight: 56,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.sky,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    marginBottom: theme.space.sm,
  },
  screen: {
    flex: 1,
    backgroundColor: theme.colors.sand,
  },
  spotSheetWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 6,
  },
  spotBanner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 6,
    gap: theme.space.sm,
    paddingHorizontal: theme.space.lg,
    paddingBottom: theme.space.sm,
    backgroundColor: theme.colors.sand,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.line,
  },
  showAllPlants: {
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.saguaro,
  },
  unbroken: {
    textAlign: "center",
  },
  savedNote: {
    position: "absolute",
    left: 16,
    zIndex: 5,
    maxWidth: "80%",
  },
  controls: {
    position: "absolute",
    top: 12,
    left: 16,
    gap: theme.space.sm,
    alignItems: "stretch",
  },
  toolRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
  },
  titleChip: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.sand,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.sm,
  },
  srOnly: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
  },
  center: {
    backgroundColor: theme.colors.sky,
    alignSelf: "stretch",
    flexShrink: 1,
    maxWidth: "100%",
    paddingHorizontal: 8,
  },
  tileBanner: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 7,
    backgroundColor: theme.colors.card,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
  },
  failureWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 6,
    backgroundColor: theme.colors.sand,
    paddingHorizontal: theme.space.lg,
    paddingBottom: 8,
  },
  fixture: {
    position: "absolute",
    left: 16,
    bottom: 88,
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  tool: {
    ...MAP_TOOL_FACE,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: 16,
    flexGrow: 1,
    flexBasis: 0,
    flexShrink: 1,
  },
  toolLabel: {
    textAlign: "center",
    width: "100%",
  },
  panel: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 150,
    backgroundColor: theme.colors.sand,
    borderRadius: theme.radius.lg,
    padding: theme.space.md,
    maxHeight: "50%",
  },
  listSheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    top: "34%",
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    zIndex: 8,
    ...theme.shadow.card,
    elevation: 12,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.sm,
    paddingHorizontal: theme.space.md,
    paddingTop: theme.space.md,
    paddingBottom: theme.space.sm,
  },
  listScroll: {
    flex: 1,
    minHeight: 0,
  },
  listContent: {
    paddingHorizontal: theme.space.md,
    gap: theme.space.sm,
  },
  listGap: {
    gap: theme.space.sm,
  },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    padding: theme.space.md,
    gap: theme.space.sm,
    overflow: "hidden",
    ...theme.shadow.card,
    zIndex: pinCardLayer.zIndex,
    elevation: pinCardLayer.elevation,
  },
  sheetScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  cardScrollWrap: {
    position: "relative",
    flexShrink: 1,
    minHeight: 0,
  },
  cardScrollTrack: {
    position: "absolute",
    top: 2,
    bottom: 2,
    right: 2,
    width: 8,
    borderRadius: 8,
    backgroundColor: PERSISTENT_SCROLL_TRACK,
  },
  cardScrollThumb: {
    position: "absolute",
    left: 0,
    right: 0,
    borderRadius: 8,
    backgroundColor: PERSISTENT_SCROLL_THUMB,
  },
  sheetScrollContent: {
    gap: theme.space.sm,
  },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.md,
  },
  yardCloseRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: theme.space.sm,
    rowGap: theme.space.sm,
  },
  yardCloseButton: {
    marginLeft: "auto",
  },
  yardIdentity: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.space.md,
  },
  yardCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  stackedName: {
    alignItems: "flex-start",
    alignSelf: "stretch",
    gap: theme.space.sm,
  },
  cardClose: {
    minHeight: 48,
    minWidth: 48,
    flexShrink: 0,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.space.sm,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.ink,
    backgroundColor: theme.colors.surface,
  },
  cardCloseFull: {
    alignSelf: "stretch",
    width: "100%",
  },
  close: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
    flexShrink: 1,
    justifyContent: "center",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  sheetBody: {
    flexDirection: "row",
    gap: theme.space.md,
    alignItems: "center",
  },
  sheetThumb: {
    width: 72,
    height: 72,
    flexShrink: 0,
    borderRadius: theme.radius.md,
    overflow: "hidden",
  },
  sheetCopy: {
    flex: 1,
    gap: 2,
  },
  italic: {
    fontStyle: "italic",
  },
  cardCallout: {
    borderLeftWidth: 4,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    gap: theme.space.xs,
  },
  cardDanger: {
    borderLeftColor: theme.colors.danger,
    backgroundColor: theme.colors.dangerBg,
  },
  cardCaution: {
    borderLeftColor: theme.colors.terracotta,
    backgroundColor: theme.colors.cautionBg,
  },
  cardCalloutLabel: {
    fontSize: theme.fontSize.eyebrow,
    lineHeight: 20,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.4,
  },
  cardDangerLabel: {
    color: theme.colors.danger,
  },
  cardCautionLabel: {
    color: theme.colors.terracotta,
  },
  sheetButtons: {
    flexDirection: "row",
    gap: theme.space.sm,
    alignItems: "center",
  },
  grow: {
    flex: 1,
  },
});
