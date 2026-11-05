import { useRef, useState, type ReactNode } from "react";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { calloutBody } from "@/components/calloutText";
import { Disclosure } from "@/components/Disclosure";
import { FormattedText, openLink } from "@/components/FormattedText";
import { LookCloserCard } from "@/components/LookCloserCard";
import { SpotActions } from "@/components/SpotActions";
import { readFontScale } from "@/components/fontScale";
import { PhotoGallery } from "@/components/PhotoGallery";
import { PlantMap } from "@/components/PlantMap";
import { PlantSwipeFooter } from "@/components/PlantSwipeFooter";
import { SavedPlantsNote } from "@/components/SavedPlantsNote";
import { Screen } from "@/components/Screen";
import { AppText, FavoriteButton } from "@/components/ui";
import { PlantStickyHeader } from "@/components/PlantStickyHeader";
import { PlantPagePhotos } from "@/components/PlantPagePhotos";
import type { MapPinInput } from "@/components/mapHtml";
import { plantNamedOnCard } from "@/data/factCardOpen";
import { categoryChipLabel } from "@/data/filters";
import { lookCloserForMonth } from "@/data/lookCloser";
import { plantFooterIsSticky, plantFooterMetrics } from "@/data/plantFooter";
import { parseSpotParam, plantSpotState, spotMapParams, spotPermissionKind, visibleSpots } from "@/data/plantSpots";
import { cameFromLabel, freshSpotOrigin, lockSpotOrder, mapSpotOrder, spotFixAgeMs, spotOrderReady, spotPinAccessLabel, type OrderedSpot } from "@/data/spotGroups";
import {
  plantChangeAnnouncement,
  plantEdgeHint,
  plantSessionForEntry,
  plantSwipeEnabled,
  plantSwipeTarget,
  rememberReturnPlant,
  type PlantSession,
  type PlantSwipeMove,
} from "@/data/plantSwipe";
import { shortScientificName } from "@/data/text";
import type { PlantView, SectionGroup } from "@/data/types";
import { useCatalog, useFavorites, useUserLocation } from "@/state/AppState";
import { categoryGlyph, theme } from "@/theme/theme";
import { PrivateYardChip } from "@/components/PrivateYardChip";
import { plantShowsPrivateYard, privateYardPinName } from "@/data/yardExactSpotCopy";

const GROUPS: { group: SectionGroup; title: string; icon: string }[] = [
  { group: "description", title: "Description", icon: "📖" },
  { group: "life", title: "Life Cycle", icon: "↻" },
  { group: "uses", title: "Uses & Edibility", icon: "🍽" },
  { group: "history", title: "Local History", icon: "📜" },
  { group: "wildlife", title: "Wildlife", icon: "🐦" },
  { group: "more", title: "More notes", icon: "•" },
];

export default function PlantDetailScreen() {
  const params = useLocalSearchParams<{ id: string; yard?: string; trail?: string; name?: string; spot?: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const yard = Array.isArray(params.yard) ? params.yard[0] : params.yard;
  const trailToken = Array.isArray(params.trail) ? params.trail[0] : params.trail;
  const requestedName = Array.isArray(params.name) ? params.name[0] : params.name;
  const spotParam = Array.isArray(params.spot) ? params.spot[0] : params.spot;
  const catalog = useCatalog();
  const place = useUserLocation();
  const spotLock = useRef<{ key: string; value: OrderedSpot[] } | null>(null);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [trail] = useState<PlantSession | null>(() => plantSessionForEntry(trailToken));
  const loaded = plantNamedOnCard(
    { plantId: id ?? "", commonName: requestedName ?? "" },
    catalog.plants,
  );
  const plant =
    loaded && __DEV__ && yard === "1"
      ? { ...loaded, locations: loaded.locations.map((spot) => ({ ...spot, privateYard: true })) }
      : loaded;
  const index = trail && id ? trail.ids.indexOf(id) : -1;
  const count = trail?.ids.length ?? 0;
  const enabled = index >= 0 && plantSwipeEnabled(count);

  function neighborName(offset: number): string | null {
    if (!trail || index < 0) return null;
    const nextIndex = index + offset;
    if (nextIndex < 0 || nextIndex >= trail.ids.length) return null;
    return catalog.getPlant(trail.ids[nextIndex])?.commonName ?? "Plant";
  }

  function showEdge(edge: "first" | "last") {
    AccessibilityInfo.announceForAccessibility(plantEdgeHint(edge));
  }

  function finish(move: PlantSwipeMove) {
    if (!trail || index < 0) return;
    const target = plantSwipeTarget(index, trail.ids.length, move);
    if (target.edge) {
      showEdge(target.edge);
      return;
    }
    if (move === "none" || target.index === index) return;
    const nextId = trail.ids[target.index];
    const next = catalog.getPlant(nextId);
    rememberReturnPlant(nextId);
    router.setParams({ id: nextId, yard: "", trail: trail.token, spot: "" });
    if (next) {
      AccessibilityInfo.announceForAccessibility(plantChangeAnnouncement(next.commonName, target.index, trail.ids.length));
    }
  }

  function onPlantSwipeAction(event: { nativeEvent: { actionName: string } }) {
    if (event.nativeEvent.actionName === "decrement") finish("previous");
    if (event.nativeEvent.actionName === "increment") finish("next");
  }

  const fixAgeMs = spotFixAgeMs(place.locationFixedAt, Date.now());
  const noFreshFix = freshSpotOrigin(place.location, fixAgeMs) == null;
  const spotState = plant
    ? plantSpotState({
        spots: plant.locations,
        openedSpot: parseSpotParam(spotParam),
        permission: spotPermissionKind({ status: place.permission, canAskAgain: place.canAskAgain }),
        known: place.permissionKnown,
        device: place.location,
        fixAgeMs,
        fontScale: readFontScale(),
        windowHeight: window.height,
      })
    : null;
  const orderedSpots = plant
    ? (() => {
        const key = `${plant.id}:${plant.locations.map((spot) => spot.id ?? `${spot.latitude},${spot.longitude}`).join("|")}`;
        const ready = spotOrderReady({
          permissionKnown: place.permissionKnown,
          phase: place.phase,
          fix: place.location,
        });
        if (!ready) return mapSpotOrder(plant.locations, { device: null, fixAgeMs: null });
        const order = mapSpotOrder(plant.locations, {
          device: place.location,
          fixAgeMs,
        });
        const locked = lockSpotOrder(spotLock.current, key, order);
        spotLock.current = locked;
        return locked.value;
      })()
    : [];
  const openedSpot = orderedSpots.find((spot) => spot.number === parseSpotParam(spotParam)) ?? null;
  const spotBar =
    plant && spotState && spotState.actions.length > 0 ? (
      <SpotActions
        plantId={plant.id}
        actions={spotState.actions}
        note={spotState.note}
        showUseMyLocation={spotState.showUseMyLocation}
        onUseMyLocation={() => {
          void place.showMe();
        }}
      />
    ) : null;
  const metrics = enabled ? plantFooterMetrics(window.width, readFontScale(), index, count, insets.bottom) : null;
  const sticky = metrics ? plantFooterIsSticky(metrics.height, window.height) : false;
  const swipeFooter = enabled ? (
    <View
      accessibilityActions={[
        { name: "decrement", label: "Previous plant" },
        { name: "increment", label: "Next plant" },
      ]}
      onAccessibilityAction={onPlantSwipeAction}
    >
      <PlantSwipeFooter
        index={index}
        count={count}
        previousName={neighborName(-1)}
        nextName={neighborName(1)}
        onPrevious={() => finish("previous")}
        onNext={() => finish("next")}
      />
    </View>
  ) : null;
  const spotSticky = Boolean(spotState?.sticky && spotBar);

  return (
    <Screen
      header={
        plant ? (
          <PlantStickyHeader
            commonName={plant.commonName}
            scientificName={plant.scientificName ? shortScientificName(plant.scientificName) : undefined}
            scrolled={headerScrolled}
          />
        ) : (
          <PlantStickyHeader commonName="Plant" scrolled={headerScrolled} />
        )
      }
      onScroll={(offsetY) => {
        const next = offsetY > 8;
        setHeaderScrolled((current) => (current === next ? current : next));
      }}
      footer={
        spotSticky || sticky ? (
          <View style={styles.footerStack}>
            {spotSticky ? spotBar : null}
            {sticky ? swipeFooter : null}
          </View>
        ) : undefined
      }
      landmark={plant?.commonName ?? "Plant"}
      refreshing={catalog.refreshing}
      onRefresh={catalog.staging ? () => void catalog.refresh() : undefined}
    >
      <SavedPlantsNote />
      <Stack.Screen options={{ headerShown: false, title: plant?.commonName ?? "Plant" }} />
      {plant ? (
        <PlantBody
          plant={plant}
          found={spotState?.found ?? null}
          spotBar={spotSticky ? null : spotBar}
          orderedSpots={orderedSpots}
          openedSpot={openedSpot}
          noFreshFix={noFreshFix}
        />
      ) : (
        <Missing />
      )}
      {swipeFooter && !sticky ? <View style={styles.flowFooter}>{swipeFooter}</View> : null}
    </Screen>
  );
}

function Missing() {
  return (
    <View style={styles.column}>
      <AppText kind="title1" accessibilityRole="header">
        Plant not found
      </AppText>
      <AppText>That plant is not in this version of the app. Go back and pick another one.</AppText>
    </View>
  );
}

function PlantBody({
  plant,
  found,
  spotBar,
  orderedSpots,
  openedSpot,
  noFreshFix,
}: {
  plant: PlantView;
  found: string | null;
  spotBar: ReactNode;
  orderedSpots: ReturnType<typeof mapSpotOrder>;
  openedSpot: ReturnType<typeof mapSpotOrder>[number] | null;
  noFreshFix: boolean;
}) {
  const favorites = useFavorites();
  const month = new Date().getMonth() + 1;
  const prompts = lookCloserForMonth(plant.lookCloser, month);
  const category = plant.category;
  const spots = visibleSpots(plant.locations);
  const [photosOpen, setPhotosOpen] = useState(false);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const [viewerRequest, setViewerRequest] = useState(0);
  const pins: MapPinInput[] = orderedSpots.map((spot) => {
    const source = spots.find(
      (item) => Math.abs(item.latitude - spot.latitude) < 1e-6 && Math.abs(item.longitude - spot.longitude) < 1e-6,
    );
    return {
      id: plant.id,
      name: privateYardPinName(plant.commonName, source?.privateYard),
      number: spot.number,
      latitude: spot.latitude,
      longitude: spot.longitude,
      color: theme.colors.saguaro,
      glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
      accessLabel: spotPinAccessLabel(plant.commonName, spot, noFreshFix),
    };
  });

  const photoInput = plant.photos.map((photo) => ({
    file: photo.file,
    caption: photo.caption,
    locationId: photo.locationId,
    sortOrder: photo.sortOrder,
    remoteUri: photo.remoteUri,
  }));
  return (
    <View style={styles.column}>
      <PlantPagePhotos
        photos={photoInput}
        spots={orderedSpots}
        onOpenPhoto={(file) => {
          const index = plant.photos.findIndex((photo) => photo.file === file);
          setViewerAt(index < 0 ? 0 : index);
          setViewerRequest((request) => request + 1);
          setPhotosOpen(true);
        }}
      />
      {plant.photos.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View photos of ${plant.commonName}`}
          onPress={() => {
            setViewerAt(null);
            setPhotosOpen(true);
          }}
          style={styles.source}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.sourceText}>
            View photos
          </AppText>
        </Pressable>
      ) : null}
      {photosOpen ? (
        <PhotoGallery
          photos={plant.photos}
          plantName={plant.commonName}
          plantId={plant.id}
          startViewerAt={viewerAt}
          viewerRequest={viewerRequest}
          onViewerClose={() => setViewerAt(null)}
        />
      ) : null}
      {found ? <AppText>{found}</AppText> : null}
      {openedSpot ? <AppText>{`📍 ${cameFromLabel(openedSpot)}`}</AppText> : null}
      {spotBar}
      <AppText kind="title3" accessibilityRole="header">
        About
      </AppText>
      {plantShowsPrivateYard(spots) ? <PrivateYardChip /> : null}
      {category ? (
        <AppText kind="body" color={theme.colors.inkMuted}>
          {categoryChipLabel(category)}
        </AppText>
      ) : null}
      {plant.summary ? <AppText kind="bodyLarge">{plant.summary}</AppText> : null}
      {plant.caution ? <Caution summary={plant.caution.summary} level={plant.caution.level} /> : null}
      {plant.bloomSeason ? <AppText>Blooms: {plant.bloomSeason}</AppText> : null}
      {plant.lifeCycle ? <AppText kind="caption" color={theme.colors.inkMuted}>{plant.lifeCycle}</AppText> : null}
      <View style={styles.buttonInset}>
        <FavoriteButton
          large
          saved={favorites.isSaved(plant.id)}
          plantName={plant.commonName}
          onPress={() => favorites.toggle(plant.id)}
        />
      </View>
      {prompts.map((entry) => (
        <LookCloserCard key={entry.prompt} plant={plant} prompt={entry.prompt} month={month} onPlantPage showWhere={false} />
      ))}
      {GROUPS.map((group) => {
        const sections = plant.sections.filter((section) => section.group === group.group);
        if (sections.length === 0) return null;
        return (
          <Disclosure key={group.group} title={group.title} icon={group.icon} startOpen={group.group === "description"}>
            {sections.map((section) => (
              <View key={section.id} style={styles.section}>
                {sections.length > 1 ? (
                  <AppText kind="title3" accessibilityRole="header">
                    {section.title}
                  </AppText>
                ) : null}
                <FormattedText text={section.body} />
              </View>
            ))}
          </Disclosure>
        );
      })}
      <Disclosure title="Where to find it" icon="📍">
        {spots.length === 0 ? (
          <AppText>We do not have a saved spot for this plant yet.</AppText>
        ) : (
          <View style={styles.section}>
            {spots.map((spot) => (
              <View key={`${spot.latitude},${spot.longitude}`} style={styles.section}>
                <AppText>
                  {[spot.pathName, spot.note, spot.recordedOn ? `Noted ${spot.recordedOn}.` : ""]
                    .filter(Boolean)
                    .join(". ")}
                </AppText>
              </View>
            ))}
            {spots.some((spot) => spot.pathNameNote) ? (
              <AppText kind="caption" color={theme.colors.inkMuted}>
                {spots.find((spot) => spot.pathNameNote)?.pathNameNote}
              </AppText>
            ) : null}
            <PlantMap pins={pins} height={240} />
            <AppText kind="caption" color={theme.colors.inkMuted}>
              Plus and minus zoom the map. Street map © OpenStreetMap contributors, via OpenFreeMap.
            </AppText>
          </View>
        )}
      </Disclosure>
      {plant.sources.length > 0 ? (
        <Disclosure title="Where these facts come from" icon="🔗">
          {plant.sources.map((source) => (
            <Pressable
              key={source.url}
              accessibilityRole="link"
              accessibilityLabel={source.title}
              accessibilityHint="Opens this source in the browser"
              onPress={() => void openLink(source.url)}
              style={styles.source}
            >
              <AppText kind="button" color={theme.colors.saguaro} style={styles.sourceText}>
                {source.title}
              </AppText>
            </Pressable>
          ))}
        </Disclosure>
      ) : null}
    </View>
  );
}

function Caution({ summary, level }: { summary: string; level: "danger" | "caution" }) {
  const danger = level === "danger";
  const label = danger ? "⚠️ DANGER" : "⚠️ CAUTION";
  const body = calloutBody(summary);
  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={`${label}. ${body}`}
      style={[styles.caution, danger ? styles.danger : styles.warn]}
    >
      <AppText style={[styles.calloutLabel, danger ? styles.dangerLabel : styles.cautionLabel]}>{label}</AppText>
      <AppText>{body}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  headerBar: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
  },
  footerStack: {
    gap: theme.space.sm,
  },
  flowFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.line,
    paddingTop: theme.space.sm,
  },
  column: {
    gap: theme.space.md,
  },
  buttonInset: {
    marginHorizontal: theme.space.xs,
  },
  italic: {
    fontStyle: "italic",
  },
  section: {
    gap: theme.space.sm,
  },
  caution: {
    borderLeftWidth: 4,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
    backgroundColor: theme.colors.surface,
  },
  danger: {
    borderLeftColor: theme.colors.danger,
    backgroundColor: theme.colors.dangerBg,
  },
  warn: {
    borderLeftColor: theme.colors.terracotta,
    backgroundColor: theme.colors.cautionBg,
  },
  calloutLabel: {
    fontSize: theme.fontSize.eyebrow,
    lineHeight: 20,
    fontWeight: theme.fontWeight.bold,
    letterSpacing: 0.4,
  },
  dangerLabel: {
    color: theme.colors.danger,
  },
  cautionLabel: {
    color: theme.colors.terracotta,
  },
  source: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingVertical: theme.space.sm,
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  sourceText: {
    textDecorationLine: "underline",
  },
});
