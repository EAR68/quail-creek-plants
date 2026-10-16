import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { PlantFilters } from "@/components/PlantFilters";
import { PlantImage } from "@/components/PlantImage";
import { PlantMap } from "@/components/PlantMap";
import { PlantRow } from "@/components/PlantRow";
import { AppButton, AppText, FavoriteButton } from "@/components/ui";
import type { MapPinInput } from "@/components/mapHtml";
import { applyFilters, categoryChipLabel } from "@/data/filters";
import { closestMeters, distanceLabel } from "@/data/distance";
import { shortScientificName } from "@/data/text";
import { sortByDistance } from "@/data/nearby";
import { bundledCatalog } from "@/services/catalogSource";
import { useFavorites, usePlantFilters, useUserLocation } from "@/state/AppState";
import { categoryGlyph, categoryThumb, theme } from "@/theme/theme";

export default function MapScreen() {
  const params = useLocalSearchParams<{ saved?: string }>();
  const savedOnly = params.saved === "1";
  const plants = bundledCatalog.listPlants();
  const { filters, active } = usePlantFilters();
  const favorites = useFavorites();
  const { location, message, busy, showMe } = useUserLocation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showList, setShowList] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [areaHeight, setAreaHeight] = useState(0);

  const filtered = useMemo(() => {
    const byFilter = applyFilters(plants, filters);
    if (!savedOnly) return byFilter;
    return byFilter.filter((plant) => favorites.ids.includes(plant.id));
  }, [favorites.ids, filters, plants, savedOnly]);

  const rows = useMemo(() => sortByDistance(filtered, location), [filtered, location]);
  const pins = useMemo<MapPinInput[]>(
    () =>
      filtered.flatMap((plant) =>
        plant.locations.map((spot, index) => ({
          id: plant.id,
          name: plant.commonName,
          number: index + 1,
          latitude: spot.latitude,
          longitude: spot.longitude,
          color: theme.colors.saguaro,
          glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
        })),
      ),
    [filtered],
  );
  const selected = filtered.find((plant) => plant.id === selectedId) ?? null;
  const selectedMeters =
    selected && location ? closestMeters(location, selected.locations) : undefined;

  function onAreaLayout(event: LayoutChangeEvent) {
    const next = Math.round(event.nativeEvent.layout.height);
    if (next > 0 && next !== areaHeight) setAreaHeight(next);
  }

  return (
    <View style={styles.screen} onLayout={onAreaLayout}>
      <PlantMap
        pins={pins}
        userLocation={location}
        onSelect={(id) => {
          setSelectedId(id);
          setSheetOpen(true);
        }}
        selectedId={selectedId}
        height={areaHeight || 480}
        onAvailability={(available) => {
          if (!available) setShowList(true);
        }}
      />
      <View style={styles.top} pointerEvents="box-none">
        <View style={styles.titleChip}>
          <AppText kind="title1">Map</AppText>
        </View>
        <AppButton
          label={busy ? "Finding you…" : "◎ Center on me"}
          onPress={() => void showMe()}
          disabled={busy}
          tone="primary"
          accessibilityLabel="Center on me"
          style={styles.center}
        />
      </View>
      <View style={styles.tools} pointerEvents="box-none">
        <Pressable accessibilityRole="button" onPress={() => setShowList((value) => !value)} style={styles.tool}>
          <AppText kind="button" color={theme.colors.saguaro} style={styles.toolText}>
            {showList ? "Hide list" : "Show list"}
          </AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowFilters((value) => !value)}
          style={styles.tool}
        >
          <AppText kind="button" color={theme.colors.saguaro} style={styles.toolText}>
            {active ? "Filters on" : "Filters"}
          </AppText>
        </Pressable>
      </View>
      {message ? (
        <View style={styles.message}>
          <AppText>{message}</AppText>
        </View>
      ) : null}
      {showFilters ? (
        <View style={styles.panel}>
          <PlantFilters plants={plants} />
          {savedOnly ? (
            <AppButton label="Show every plant" href="/map" tone="text" />
          ) : null}
        </View>
      ) : null}
      {showList ? (
        <View style={styles.listPanel}>
          {rows.length === 0 ? (
            <AppText>No plants match.</AppText>
          ) : (
            rows.map(({ plant, meters }) => <PlantRow key={plant.id} plant={plant} meters={meters} />)
          )}
        </View>
      ) : null}
      {selected && sheetOpen ? (
        <View style={styles.sheet}>
          <View style={styles.sheetBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Collapse preview"
              onPress={() => setSheetOpen(false)}
              style={styles.sheetAction}
            >
              <AppText kind="button" color={theme.colors.saguaro} style={styles.toolText}>
                ▼ Collapse
              </AppText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close preview"
              onPress={() => setSelectedId(null)}
              style={styles.close}
            >
              <AppText kind="button">✕ Close</AppText>
            </Pressable>
          </View>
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
                  height={72}
                  label={`${selected.commonName}, ${selected.photos[0].caption}`}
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
          {selected.caution ? <AppText>{selected.caution.summary}</AppText> : null}
          <View style={styles.sheetButtons}>
            <View style={styles.grow}>
              <AppButton
                label="More details ›"
                href={{ pathname: "/plant/[id]", params: { id: selected.id } }}
                accessibilityLabel={`More details about ${selected.commonName}`}
              />
            </View>
            <FavoriteButton
              saved={favorites.isSaved(selected.id)}
              plantName={selected.commonName}
              onPress={() => favorites.toggle(selected.id)}
            />
          </View>
        </View>
      ) : selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Expand ${selected.commonName}`}
          onPress={() => setSheetOpen(true)}
          style={styles.expand}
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
  top: {
    position: "absolute",
    top: 12,
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: theme.space.sm,
  },
  titleChip: {
    backgroundColor: theme.colors.sand,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.sm,
  },
  center: {
    backgroundColor: theme.colors.sky,
    alignSelf: "flex-start",
  },
  tools: {
    position: "absolute",
    left: 16,
    top: 88,
    gap: theme.space.sm,
  },
  tool: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.space.md,
  },
  toolText: {
    textDecorationLine: "underline",
  },
  message: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 150,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: theme.space.md,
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
  listPanel: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    gap: theme.space.sm,
    maxHeight: "46%",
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
    ...theme.shadow.card,
  },
  sheetBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sheetAction: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
  },
  close: {
    minHeight: theme.size.minTap,
    minWidth: theme.size.minTap,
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
