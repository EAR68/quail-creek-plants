import { useEffect, useMemo, useRef, useState } from "react";
import { PixelRatio, Platform, Pressable, ScrollView, StatusBar, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import Constants from "expo-constants";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlantDetailsButton } from "@/components/PlantDetailsButton";
import { PlantFilters } from "@/components/PlantFilters";
import { PlantImage } from "@/components/PlantImage";
import { PlantMap } from "@/components/PlantMap";
import { PlantRow } from "@/components/PlantRow";
import { calloutBody } from "@/components/calloutText";
import { pinCardLayer } from "@/components/plantDetails";
import { AppButton, AppText, FavoriteButton } from "@/components/ui";
import type { MapPinInput } from "@/components/mapHtml";
import { colocatedPins } from "@/data/colocatedPins";
import { applyFilters, categoryChipLabel } from "@/data/filters";
import { closestMeters, distanceLabel } from "@/data/distance";
import { shortScientificName } from "@/data/text";
import { sortByDistance } from "@/data/nearby";
import { bundledCatalog } from "@/services/catalogSource";
import { useFavorites, usePlantFilters, useUserLocation } from "@/state/AppState";
import { centerButtonLineClamp } from "@/components/centerControl";
import { FALLBACK_COPY, mapFallbackLayout } from "@/components/mapFallback";
import { PLANT_CARD_SETTLE_MS, SHEET_ACTION_GAP, focusedMapLayout, plantCardFit, plantCardScrollMax } from "@/components/plantCard";
import { plantCountPhrase } from "@/components/mapPageScript";
import { androidZoomShift, listBottomPad, mapChrome } from "@/components/safeInset";
import { NORMAL_CONTROLS_RIGHT, toolButtonWidth, toolRowLayout } from "@/components/toolRow";
import { categoryGlyph, categoryThumb, theme } from "@/theme/theme";

export default function MapScreen() {
  const params = useLocalSearchParams<{ saved?: string; plant?: string; fixture?: string }>();
  const savedOnly = params.saved === "1";
  const focusPlant = typeof params.plant === "string" ? params.plant : undefined;
  const fixtureParam = __DEV__ && params.fixture === "colocated";
  const [fixtureOn, setFixtureOn] = useState(fixtureParam);
  const [sawFixtureParam, setSawFixtureParam] = useState(fixtureParam);
  if (fixtureParam && !sawFixtureParam) {
    setSawFixtureParam(true);
    setFixtureOn(true);
  }
  const plants = bundledCatalog.listPlants();
  const { filters, active } = usePlantFilters();
  const favorites = useFavorites();
  const { location, busy, showMe } = useUserLocation();
  const [selectedId, setSelectedId] = useState<string | null>(focusPlant ?? null);
  const [showList, setShowList] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [focusedPlant, setFocusedPlant] = useState(focusPlant);
  if (focusPlant && focusPlant !== focusedPlant) {
    setFocusedPlant(focusPlant);
    setSelectedId(focusPlant);
    setSheetOpen(true);
    setShowList(false);
  }
  const [clusterIds, setClusterIds] = useState<string[]>([]);
  const [mapAttempt, setMapAttempt] = useState(0);
  const [mapAvailable, setMapAvailable] = useState(true);
  const [areaHeight, setAreaHeight] = useState(0);
  const [stackBottom, setStackBottom] = useState(0);
  const [controlsRight, setControlsRight] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [barHeight, setBarHeight] = useState<number>(theme.size.minTap);
  const sheetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();
  const tools = toolRowLayout(fontScale, windowSize.width);
  const mapHeight = areaHeight || windowSize.height;
  const focusLayout = focusedMapLayout(windowSize.width, mapHeight, fontScale);
  const controlsBottom = stackBottom > 0 ? stackBottom : focusLayout.controlsBottom;
  const cardFit = plantCardFit(mapHeight, { fontScale, controlsBottom });
  const cardCap = cardFit.sheetHeight;
  const scrollMax = !cardFit.collapsed && cardCap > 0 ? plantCardScrollMax(cardCap, barHeight, theme.space.md, theme.space.sm) : 0;
  const measuredSheet = sheetHeight > 0 && sheetHeight <= mapHeight ? sheetHeight : cardCap;
  const sheetCover = selectedId && sheetOpen ? measuredSheet : 0;
  useEffect(() => {
    if (typeof __DEV__ === "undefined" || !__DEV__ || !selectedId || !sheetOpen) return;
    console.warn("[map]", "card-open " + selectedId);
  }, [selectedId, sheetOpen]);
  useEffect(() => {
    return () => {
      if (sheetTimer.current) clearTimeout(sheetTimer.current);
    };
  }, []);
  const chrome = useMemo(() => {
    const base = mapChrome(
      Math.max(insets.top, Platform.OS === "android" ? StatusBar.currentHeight ?? 0 : 0),
      androidZoomShift({
        platform: Platform.OS,
        dev: typeof __DEV__ !== "undefined" && __DEV__,
        executionEnvironment: Constants.executionEnvironment,
      }),
    );
    const toolsTop = stackBottom > base.titleTop ? stackBottom + 8 : base.toolsTop;
    return {
      ...base,
      toolsTop,
      sheetHeight: sheetCover,
      fontScale,
      controlsRight: controlsRight || NORMAL_CONTROLS_RIGHT,
    };
  }, [controlsRight, fontScale, insets.top, sheetCover, stackBottom]);
  const listPad = listBottomPad(insets.bottom);
  const fallbackLayout = mapFallbackLayout({
    fontScale: PixelRatio.getFontScale(),
    viewportHeight: areaHeight || 844,
    topInset: chrome.titleTop,
    bottomInset: listPad,
    contentWidth: 390,
  });

  const filtered = useMemo(() => {
    const byFilter = applyFilters(plants, filters);
    if (!savedOnly) return byFilter;
    return byFilter.filter((plant) => favorites.ids.includes(plant.id));
  }, [favorites.ids, filters, plants, savedOnly]);

  const rows = useMemo(() => sortByDistance(filtered, location), [filtered, location]);
  const pins = useMemo<MapPinInput[]>(() => {
    const drawn = filtered.flatMap((plant) =>
      plant.locations.map((spot, index) => ({
        id: plant.id,
        name: plant.commonName,
        number: index + 1,
        latitude: spot.latitude,
        longitude: spot.longitude,
        color: theme.colors.saguaro,
        glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
      })),
    );
    if (__DEV__ && fixtureOn) {
      const source = drawn.length >= 3 ? drawn : plants.flatMap((plant) =>
        plant.locations.slice(0, 1).map((spot, index) => ({
          id: plant.id,
          name: plant.commonName,
          number: index + 1,
          latitude: spot.latitude,
          longitude: spot.longitude,
          color: theme.colors.saguaro,
          glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
        })),
      );
      return colocatedPins(source);
    }
    return drawn;
  }, [filtered, fixtureOn, plants]);
  const clusterPlants = clusterIds
    .map((id) => plants.find((plant) => plant.id === id))
    .filter((plant): plant is (typeof plants)[number] => Boolean(plant));
  const selected = plants.find((plant) => plant.id === selectedId) ?? null;
  const selectedMeters =
    selected && location ? closestMeters(location, selected.locations) : undefined;

  function onAreaLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next > 0 && next !== areaHeight) setAreaHeight(next);
  }

  function onControlsLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.y + event.nativeEvent.layout.height);
    setStackBottom((current) => (current === next ? current : next));
    const edge = Math.round(event.nativeEvent.layout.x + event.nativeEvent.layout.width);
    setControlsRight((current) => (current === edge ? current : edge));
  }

  function onSheetLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (sheetTimer.current) clearTimeout(sheetTimer.current);
    sheetTimer.current = setTimeout(() => {
      setSheetHeight((current) => (current === next ? current : next));
    }, PLANT_CARD_SETTLE_MS);
  }

  return (
    <View style={styles.screen} onLayout={onAreaLayout} role="main" accessibilityLabel="Map">
      <PlantMap
        key={mapAttempt}
        pins={pins}
        userLocation={location}
        chrome={chrome}
        announceList
        focusId={focusPlant}
        onSelect={(id) => {
          setClusterIds([]);
          setSelectedId(id);
          setSheetOpen(true);
        }}
        onCluster={(ids) => {
          setShowList(false);
          setShowFilters(false);
          setClusterIds(ids);
        }}
        selectedId={selectedId}
        height={areaHeight || 480}
        fallbackMode="parent"
        onAvailability={setMapAvailable}
        onShowList={() => setShowList(true)}
        onRetry={() => {
          setMapAvailable(true);
          setMapAttempt((attempt) => attempt + 1);
        }}
      />
      {mapAvailable ? null : (
        <View style={[styles.failureWrap, { paddingTop: chrome.titleTop }]} pointerEvents="box-none">
          <AppText kind="title1" accessibilityRole="header" style={styles.failureTitle}>
            Map
          </AppText>
          <ScrollView
            style={styles.failureScrollView}
            contentContainerStyle={[
              styles.failureScroll,
              fallbackLayout.centered ? styles.failureCentered : null,
            ]}
          >
            <View style={styles.failureCard}>
              <AppText kind="title2">{FALLBACK_COPY}</AppText>
              <AppButton
                label="Show list"
                onPress={() => setShowList(true)}
                accessibilityLabel="Show list of plants"
                style={styles.failureButton}
              />
              <AppButton
                label="Try again"
                tone="secondary"
                onPress={() => {
                  setMapAvailable(true);
                  setMapAttempt((attempt) => attempt + 1);
                }}
                accessibilityLabel="Try the map again"
                style={styles.failureButton}
              />
            </View>
          </ScrollView>
        </View>
      )}
      {mapAvailable ? (
      <View
        style={[
          styles.controls,
          {
            top: chrome.titleTop,
            width: focusLayout.compact
              ? Math.max(48, windowSize.width - 16 - 48 - 16)
              : tools.panelWidth,
          },
        ]}
        pointerEvents="box-none"
        onLayout={onControlsLayout}
      >
        <View style={styles.titleChip}>
          <AppText kind="title1" accessibilityRole="header">
            Map
          </AppText>
        </View>
        <AppButton
          label={busy ? "Finding you…" : "Center on me"}
          onPress={() => void showMe()}
          disabled={busy}
          tone="primary"
          accessibilityLabel="Center on me"
          numberOfLines={centerButtonLineClamp(PixelRatio.getFontScale())}
          style={styles.center}
        />
        <View style={[styles.toolRow, focusLayout.compact ? styles.toolRowCompact : null]}>
          <Pressable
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
                minWidth: focusLayout.compact ? 0 : toolButtonWidth(showList ? "Hide list" : "Show list", fontScale),
                flexBasis: focusLayout.compact ? 0 : tools.stacked ? "100%" : 0,
                flexShrink: tools.stacked ? 1 : 0,
              },
            ]}
          >
            <AppText kind="button" color={theme.colors.saguaro} numberOfLines={1}>
              {showList ? "Hide list" : "Show list"}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={active ? "Filters on" : "Filters"}
            onPress={() => setShowFilters((value) => !value)}
            style={[
              styles.tool,
              {
                minWidth: focusLayout.compact ? 0 : toolButtonWidth(active ? "Filters on" : "Filters", fontScale),
                flexBasis: focusLayout.compact ? 0 : tools.stacked ? "100%" : 0,
                flexShrink: tools.stacked ? 1 : 0,
              },
            ]}
          >
            <AppText kind="button" color={theme.colors.saguaro} numberOfLines={1}>
              {active ? "Filters on" : "Filters"}
            </AppText>
          </Pressable>
        </View>
      </View>
      ) : null}
      {mapAvailable && __DEV__ ? (
        <Pressable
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
      {mapAvailable && showFilters ? (
        <View style={[styles.panel, { top: chrome.toolsTop + chrome.toolsHeight + 8 }]}>
          <PlantFilters plants={plants} />
          {savedOnly ? (
            <AppButton label="Show every plant" href="/map" tone="text" />
          ) : null}
        </View>
      ) : null}
      {showList ? (
        <View style={styles.listSheet} accessibilityViewIsModal collapsable={false} needsOffscreenAlphaCompositing>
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
          <ScrollView style={styles.listScroll} contentContainerStyle={[styles.listContent, { paddingBottom: listPad }]}>
            {rows.length === 0 ? (
              <AppText>No plants match.</AppText>
            ) : (
              rows.map(({ plant, meters }) => <PlantRow key={plant.id} plant={plant} meters={meters} />)
            )}
          </ScrollView>
        </View>
      ) : null}
      {clusterPlants.length > 0 ? (
        <View style={styles.listSheet} accessibilityViewIsModal collapsable={false} needsOffscreenAlphaCompositing>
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
          <ScrollView style={styles.listScroll} contentContainerStyle={[styles.listContent, { paddingBottom: listPad }]}>
            {clusterPlants.map((plant) => (
              <PlantRow
                key={plant.id}
                plant={plant}
                compact
                meters={location ? closestMeters(location, plant.locations) : undefined}
                onPress={() => {
                  setClusterIds([]);
                  setSelectedId(plant.id);
                  setSheetOpen(true);
                }}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {selected && sheetOpen ? (
        <View
          style={[styles.sheet, { maxHeight: Math.min(mapHeight, cardCap) }]}
          collapsable={false}
          needsOffscreenAlphaCompositing
          onLayout={onSheetLayout}
        >
          <View
            style={styles.sheetBar}
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.height);
              setBarHeight((current) => (current === next ? current : next));
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Collapse preview"
              onPress={() => {
                setSheetOpen(false);
                setSelectedId(null);
              }}
              style={styles.sheetAction}
            >
              <AppText kind="button" color={theme.colors.saguaro}>
                ▼ Collapse
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close preview"
              onPress={() => {
                setSheetOpen(false);
                setSelectedId(null);
              }}
              style={styles.close}
            >
              <AppText kind="button">✕ Close</AppText>
            </Pressable>
          </View>
          {cardFit.collapsed ? null : (
          <ScrollView
            style={[styles.sheetScroll, scrollMax > 0 ? { maxHeight: scrollMax } : null]}
            contentContainerStyle={styles.sheetScrollContent}
          >
            <View style={styles.sheetBody}>
              <View
                style={[
                  styles.sheetThumb,
                  { backgroundColor: categoryThumb[selected.category ?? ""] ?? theme.colors.sandDeep },
                ]}
              >
                {selected.photos[0] ? (
                  <PlantImage
                    file={selected.photos[0].file}
                    thumb
                    width={72}
                    height={72}
                    label={selected.photos[0].caption}
                  />
                ) : null}
              </View>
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
            </View>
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
            <View style={styles.sheetButtons}>
              <View style={styles.grow}>
                <PlantDetailsButton id={selected.id} name={selected.commonName} />
              </View>
              <FavoriteButton
                saved={favorites.isSaved(selected.id)}
                plantName={selected.commonName}
                onPress={() => favorites.toggle(selected.id)}
              />
            </View>
          </ScrollView>
          )}
        </View>
      ) : selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Expand ${selected.commonName}`}
          onPress={() => setSheetOpen(true)}
          style={[styles.expand, pinCardLayer]}
        >
          <AppText kind="button" color={theme.colors.saguaro}>
            ▲ Expand {selected.commonName}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.sand,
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
  toolRowCompact: {
    flexWrap: "nowrap",
    height: theme.size.minTap,
    overflow: "hidden",
  },
  titleChip: {
    alignSelf: "flex-start",
    backgroundColor: theme.colors.sand,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.sm,
  },
  center: {
    backgroundColor: theme.colors.sky,
    alignSelf: "stretch",
    flexShrink: 1,
    maxWidth: "100%",
    paddingHorizontal: 8,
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
  },
  failureTitle: {
    backgroundColor: theme.colors.sand,
    alignSelf: "flex-start",
    paddingHorizontal: theme.space.sm,
  },
  failureScrollView: {
    flex: 1,
  },
  failureScroll: {
    flexGrow: 1,
    paddingVertical: theme.space.lg,
    paddingBottom: theme.space.xxl,
  },
  failureCentered: {
    justifyContent: "center",
  },
  failureCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 2,
    borderColor: theme.colors.ink,
    padding: theme.space.lg,
    gap: theme.space.md,
  },
  failureButton: {
    minHeight: 72,
    alignSelf: "stretch",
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
    minHeight: theme.size.minTap,
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: 4,
    flexGrow: 1,
    flexBasis: 0,
    flexShrink: 1,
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
  sheetScrollContent: {
    gap: theme.space.sm,
  },
  sheetBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SHEET_ACTION_GAP,
  },
  sheetAction: {
    minHeight: theme.size.minTap,
    flexShrink: 1,
    justifyContent: "center",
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
  expand: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: theme.size.button,
    minHeight: theme.size.button,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: theme.colors.white,
    paddingHorizontal: theme.space.lg,
    borderTopWidth: 1,
    borderTopColor: theme.colors.sandDeep,
  },
});
