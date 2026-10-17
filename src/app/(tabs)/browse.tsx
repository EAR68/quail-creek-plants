import { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { PlantFilters } from "@/components/PlantFilters";
import { PlantRow } from "@/components/PlantRow";
import { Screen } from "@/components/Screen";
import { AppText } from "@/components/ui";
import { applyFilters } from "@/data/filters";
import { closestMeters } from "@/data/distance";
import { searchPlants } from "@/data/searchPlants";
import { bundledCatalog } from "@/services/catalogSource";
import { usePlantFilters, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export default function BrowseScreen() {
  const plants = bundledCatalog.listPlants();
  const { filters, active, clear } = usePlantFilters();
  const { location } = useUserLocation();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => applyFilters(plants, filters), [filters, plants]);
  const visible = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return filtered;
    return searchPlants(filtered, trimmed);
  }, [filtered, query]);

  return (
    <Screen landmark="Browse Plants">
      <AppText kind="title1" accessibilityRole="header">
        Browse Plants
      </AppText>
      <TextInput
        accessibilityLabel="Search plant names"
        value={query}
        onChangeText={setQuery}
        placeholder="Search plant names"
        placeholderTextColor={theme.colors.inkMuted}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        style={styles.search}
      />
      <PlantFilters plants={plants} showClear={false} />
      <View style={styles.countRow}>
        <AppText accessibilityLiveRegion="polite" kind="caption" color={theme.colors.inkMuted}>
          {visible.length === 1 ? "1 plant" : `${visible.length} plants`}
        </AppText>
        {active || query.trim().length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear filters"
            onPress={() => {
              clear();
              setQuery("");
            }}
            style={styles.clear}
          >
            <AppText kind="button" color={theme.colors.saguaro} style={styles.clearText}>
              Clear filters
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.list}>
        {visible.map((plant) => (
          <PlantRow
            key={plant.id}
            plant={plant}
            meters={location ? closestMeters(location, plant.locations) : undefined}
          />
        ))}
      </View>
      {visible.length === 0 ? (
        <AppText>No plants match. Try another name, or clear a filter.</AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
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
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.md,
  },
  clear: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.sm,
  },
  clearText: {
    textDecorationLine: "underline",
  },
  list: {
    gap: theme.space.md,
  },
});
