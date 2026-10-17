import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { LookCloserCard } from "@/components/LookCloserCard";
import { PlantFilters } from "@/components/PlantFilters";
import { LocationDistanceBanner, PlantRow } from "@/components/PlantRow";
import { Screen } from "@/components/Screen";
import { AppButton, AppText } from "@/components/ui";
import { applyFilters } from "@/data/filters";
import { firstLookCloser } from "@/data/lookCloser";
import { sortByDistance } from "@/data/nearby";
import { bundledCatalog } from "@/services/catalogSource";
import { usePlantFilters, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export default function NearMeScreen() {
  const plants = bundledCatalog.listPlants();
  const { filters, active } = usePlantFilters();
  const { location, message, busy, showMe } = useUserLocation();
  const [showFilters, setShowFilters] = useState(false);
  const month = new Date().getMonth() + 1;

  const filtered = useMemo(() => applyFilters(plants, filters), [filters, plants]);
  const rows = useMemo(() => sortByDistance(filtered, location), [filtered, location]);
  const closer = firstLookCloser(
    rows.map((row) => row.plant),
    month,
  );

  return (
    <Screen landmark="Plants Near Me">
      <AppText kind="title1" accessibilityRole="header">
        Plants Near Me
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        {location ? "📍 Near you · Updated just now" : "📍 Quail Creek, Green Valley"}
      </AppText>
      {location ? null : (
        <AppButton
          label={busy ? "Finding you…" : "Use my location"}
          onPress={() => void showMe()}
          disabled={busy}
          tone="secondary"
        />
      )}
      {message ? <AppText>{message}</AppText> : null}
      {closer ? <LookCloserCard plant={closer.plant} prompt={closer.prompt} month={month} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showFilters }}
        onPress={() => setShowFilters((value) => !value)}
        style={styles.filterToggle}
      >
        <AppText kind="button" color={theme.colors.saguaro} style={styles.link}>
          {showFilters ? "Hide filters" : active ? "Filters are on" : "Filter plants"}
        </AppText>
      </Pressable>
      {showFilters || active ? <PlantFilters plants={plants} /> : null}
      <AppText accessibilityLiveRegion="polite" kind="caption" color={theme.colors.inkMuted}>
        {rows.length === 1 ? "1 plant" : `${rows.length} plants`}
      </AppText>
      {location || rows.length === 0 ? null : <LocationDistanceBanner />}
      <View style={styles.list}>
        {rows.map(({ plant, meters }) => (
          <PlantRow key={plant.id} plant={plant} meters={meters} />
        ))}
      </View>
      {rows.length === 0 ? (
        <AppText>No plants match these filters. Clear a filter to see more.</AppText>
      ) : null}
      <AppButton label="About this app" href="/about" tone="text" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: theme.space.md,
  },
  filterToggle: {
    minHeight: theme.size.minTap,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: theme.space.md,
    borderRadius: theme.radius.md,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  link: {
    textDecorationLine: "underline",
  },
});
