import { useMemo, useState } from "react";
import { PixelRatio, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";

import { filterChipAccessibility } from "@/components/filterChip";
import { PlantFilters } from "@/components/PlantFilters";
import { PlantRow } from "@/components/PlantRow";
import { Screen } from "@/components/Screen";
import { AppText } from "@/components/ui";
import { closestMeters } from "@/data/distance";
import { applyFilters, chipChrome } from "@/data/filters";
import { SEARCH_PLACEHOLDER, searchPlaceholderLayout } from "@/data/searchField";
import { queryFromExampleChip } from "@/data/searchExamples";
import { groupPlantSearch, matchLine, noMatchCopy, PLANT_NAMES_HEADING } from "@/data/searchPlants";
import type { PlantView } from "@/data/types";
import { usePlantFilters, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export function BrowseScreen({
  plants,
  examples = [],
  initialQuery = "",
}: {
  plants: readonly PlantView[];
  examples?: readonly string[];
  initialQuery?: string;
}) {
  const { filters, active, clear } = usePlantFilters();
  const { location } = useUserLocation();
  const { width } = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();
  const placeholder = searchPlaceholderLayout(width, fontScale);
  const [query, setQuery] = useState(initialQuery);

  const filtered = useMemo(() => applyFilters(plants, filters), [filters, plants]);
  const trimmed = query.trim();
  const searching = trimmed.length >= 2;
  const grouped = useMemo(
    () => (searching ? groupPlantSearch(filtered, trimmed) : null),
    [filtered, searching, trimmed],
  );
  const count = grouped ? grouped.names.length + grouped.tags.length : filtered.length;

  return (
    <Screen landmark="Browse Plants">
      <AppText kind="title1" accessibilityRole="header">
        Browse Plants
      </AppText>
      <View style={styles.searchRow}>
        <View style={styles.searchWrap}>
          <TextInput
            accessibilityLabel={SEARCH_PLACEHOLDER}
            allowFontScaling={false}
            value={query}
            onChangeText={setQuery}
            placeholder=""
            autoCapitalize="none"
            autoCorrect={false}
            style={[
              styles.search,
              {
                minHeight: placeholder.fieldHeight,
                fontSize: placeholder.fontSize,
                lineHeight: placeholder.lineHeight,
              },
            ]}
          />
          {query.length === 0 ? (
            <View
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={styles.placeholder}
            >
              <Text
                allowFontScaling={false}
                style={{
                  color: theme.colors.inkMuted,
                  fontSize: placeholder.fontSize,
                  lineHeight: placeholder.lineHeight,
                }}
              >
                {placeholder.text}
              </Text>
            </View>
          ) : null}
        </View>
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
      <View style={styles.countRow}>
        <AppText accessibilityLiveRegion="polite" kind="caption" color={theme.colors.inkMuted}>
          {count === 1 ? "1 plant" : `${count} plants`}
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
      <View style={styles.list}>
        {grouped ? (
          <>
            {grouped.names.length > 0 ? (
              <>
                <AppText kind="title3" accessibilityRole="header">
                  {PLANT_NAMES_HEADING}
                </AppText>
                {grouped.names.map((plant) => (
                  <PlantRow
                    key={plant.id}
                    plant={plant}
                    meters={location ? closestMeters(location, plant.locations) : undefined}
                  />
                ))}
              </>
            ) : null}
            {grouped.tags.length > 0 && grouped.tagHeading ? (
              <>
                <AppText kind="title3" accessibilityRole="header">
                  {grouped.tagHeading}
                </AppText>
                {grouped.tags.map((hit) => (
                  <PlantRow
                    key={hit.plant.id}
                    plant={hit.plant}
                    matchNote={matchLine(hit.labels)}
                    meters={location ? closestMeters(location, hit.plant.locations) : undefined}
                  />
                ))}
              </>
            ) : null}
          </>
        ) : (
          filtered.map((plant) => (
            <PlantRow
              key={plant.id}
              plant={plant}
              meters={location ? closestMeters(location, plant.locations) : undefined}
            />
          ))
        )}
      </View>
      {grouped && count === 0 ? (
        <View style={styles.empty}>
          <AppText>{noMatchCopy(trimmed)}</AppText>
          {examples.length > 0 ? (
            <View style={styles.examples}>
              {examples.map((label) => (
                <ExampleChip key={label} label={label} onPress={() => setQuery(queryFromExampleChip(label))} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {!searching && filtered.length === 0 ? (
        <AppText>No plants match. Try another name, or clear a filter.</AppText>
      ) : null}
    </Screen>
  );
}

function ExampleChip({ label, onPress }: { label: string; onPress: () => void }) {
  const chrome = chipChrome(false);
  const a11y = filterChipAccessibility(false);
  return (
    <Pressable
      accessibilityRole={a11y.accessibilityRole}
      accessibilityLabel={label}
      accessibilityState={a11y.accessibilityState}
      aria-pressed={a11y["aria-pressed"]}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: chrome.backgroundColor,
          borderColor: chrome.borderColor,
          borderWidth: chrome.borderWidth,
        },
      ]}
    >
      <AppText kind="button" color={chrome.color} style={[styles.chipText, { fontWeight: chrome.fontWeight }]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  searchWrap: {
    flex: 1,
    position: "relative",
    justifyContent: "center",
  },
  search: {
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.surface,
    color: theme.colors.ink,
    paddingHorizontal: theme.space.md,
    paddingVertical: 0,
  },
  placeholder: {
    position: "absolute",
    left: theme.space.md + 1.5,
    right: theme.space.md + 1.5,
    top: 0,
    bottom: 0,
    justifyContent: "center",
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
  empty: {
    gap: theme.space.md,
  },
  examples: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.space.sm,
  },
  chip: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    paddingHorizontal: theme.space.lg,
    borderRadius: theme.radius.pill,
  },
  chipText: {
    fontSize: theme.fontSize.body,
    lineHeight: theme.lineHeight.body,
  },
});
