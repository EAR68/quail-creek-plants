import { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { PlantFilters } from "@/components/PlantFilters";
import { PlantRow } from "@/components/PlantRow";
import { SavedPlantsNote } from "@/components/SavedPlantsNote";
import { Screen } from "@/components/Screen";
import { openPlantFromList } from "@/components/plantDetails";
import { usePlantListReturn } from "@/components/usePlantListReturn";
import { useListCardTier } from "@/components/useLargeType";
import { AppText } from "@/components/ui";
import { applyFilters } from "@/data/filters";
import { closestMeters } from "@/data/distance";
import { searchPlants } from "@/data/searchPlants";
import { useCatalog, usePlantFilters, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export default function BrowseScreen() {
  const catalog = useCatalog();
  const plants = catalog.plants;
  const { filters, active, clear } = usePlantFilters();
  const { location } = useUserLocation();
  const { scrollRef, onListLayout, onRowLayout } = usePlantListReturn();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => applyFilters(plants, filters), [filters, plants]);
  const visible = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return filtered;
    return searchPlants(filtered, trimmed);
  }, [filtered, query]);
  const order = useMemo(() => visible.map((plant) => plant.id), [visible]);
  const cardTier = useListCardTier(visible.map((plant) => plant.commonName));

  return (
    <Screen
      scrollRef={scrollRef}
      landmark="Browse Plants"
      refreshing={catalog.refreshing}
      onRefresh={catalog.staging ? () => void catalog.refresh() : undefined}
    >
      <SavedPlantsNote />
      <AppText kind="title1" accessibilityRole="header">
        Browse Plants
      </AppText>
      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search plant names"
          value={query}
          onChangeText={setQuery}
          placeholder="Search plant names"
          placeholderTextColor={theme.colors.inkMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.search}
        />
        {query.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={() => setQuery("")}
            style={styles.searchClear}
          >
            <AppText kind="button" color={theme.colors.ink}>
              ✕
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <PlantFilters plants={plants} showClear={false} />
      {catalog.ready ? (
      <>
      <View style={styles.countRow}>
        <AppText accessibilityLiveRegion="polite" kind="caption" color={theme.colors.inkMuted}>
          {visible.length === 1 ? "1 plant" : `${visible.length} plants`}
        </AppText>
        {active ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear filters"
            onPress={clear}
            style={styles.clear}
          >
            <AppText kind="button" color={theme.colors.saguaro}>
              Clear filters
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <View onLayout={onListLayout} style={styles.list}>
        {visible.map((plant) => (
          <PlantRow
            key={plant.id}
            plant={plant}
            meters={location ? closestMeters(location, plant.locations) : undefined}
            tier={cardTier}
            onLayout={onRowLayout(plant.id)}
            onOpen={() => openPlantFromList(plant.id, order, "list")}
          />
        ))}
      </View>
      {visible.length === 0 ? (
        <AppText>No plants match. Try another name, or clear a filter.</AppText>
      ) : null}
      </>
      ) : (
        <AppText accessibilityLiveRegion="polite" kind="title1">
          Loading plants…
        </AppText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  search: {
    flex: 1,
    minHeight: theme.size.button,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    fontSize: theme.fontSize.body,
    lineHeight: theme.lineHeight.body,
    paddingHorizontal: theme.space.md,
  },
  searchClear: {
    width: theme.size.minTap,
    minHeight: theme.size.minTap,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.md,
  },
  clear: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.md,
    borderWidth: 2,
    borderColor: theme.colors.saguaro,
    backgroundColor: theme.colors.surface,
  },
  list: {
    gap: theme.space.md,
  },
});
