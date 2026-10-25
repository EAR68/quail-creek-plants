import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { FactOfTheDay } from "@/components/FactOfTheDay";
import { LocationStrip } from "@/components/LocationStrip";
import { PlantFilters } from "@/components/PlantFilters";
import { PlantRow } from "@/components/PlantRow";
import { SavedPlantsNote } from "@/components/SavedPlantsNote";
import { Screen } from "@/components/Screen";
import { openPlantDetails, openPlantFromList } from "@/components/plantDetails";
import { plantNamedOnCard } from "@/data/factCardOpen";
import { usePlantListReturn } from "@/components/usePlantListReturn";
import { AppButton, AppText } from "@/components/ui";
import { nextFactOffset } from "@/data/dailyFact";
import { applyFilters } from "@/data/filters";
import { homeListStripPhase } from "@/data/homeListOrder";
import { homeScreenModel } from "@/data/homeScreen";
import { useCatalog, usePlantFilters, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export default function NearMeScreen() {
  const catalog = useCatalog();
  const plants = catalog.plants;
  const { filters, active } = usePlantFilters();
  const { phase, showMe, listReady, listOrigin, pinListOrder, noteHomeFocus } = useUserLocation();
  const { scrollRef, onListLayout, onRowLayout } = usePlantListReturn();
  const [showFilters, setShowFilters] = useState(false);
  const [factOffset, setFactOffset] = useState(0);
  const filtered = useMemo(() => (catalog.ready ? applyFilters(plants, filters) : []), [catalog.ready, filters, plants]);
  const model = homeScreenModel({
    catalogReady: catalog.ready,
    plants: filtered,
    catalogPlants: plants,
    listReady,
    origin: listOrigin,
    date: new Date(),
    factOffset,
  });
  const order = useMemo(() => (model.rows ?? []).map((row) => row.id), [model.rows]);

  useFocusEffect(
    useCallback(() => {
      noteHomeFocus();
    }, [noteHomeFocus]),
  );

  return (
    <Screen
      scrollRef={scrollRef}
      landmark="Plants Near Me"
      refreshing={catalog.refreshing}
      onRefresh={() => {
        pinListOrder();
        if (catalog.staging) void catalog.refresh();
      }}
    >
      <SavedPlantsNote />
      <AppText kind="title1" accessibilityRole="header">
        Plants Near Me
      </AppText>
      <LocationStrip phase={homeListStripPhase(listReady, listOrigin, phase)} onAsk={() => void showMe()} />
      {model.fact ? (
        <FactOfTheDay
          fact={model.fact}
          onAnother={() => setFactOffset((current) => nextFactOffset(current, model.factCount))}
          onOpen={
            model.seePlantId
              ? (shown) => {
                  const target = plantNamedOnCard(shown, plants);
                  if (!target) return;
                  openPlantDetails(target.id, target.commonName);
                }
              : undefined
          }
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showFilters }}
        onPress={() => setShowFilters((value) => !value)}
        style={styles.filterToggle}
      >
        <AppText kind="button" color={theme.colors.saguaro}>
          {showFilters ? "Hide filters" : active ? "Filters are on" : "Filter plants"}
        </AppText>
      </Pressable>
      {showFilters || active ? <PlantFilters plants={plants} /> : null}
      {model.loading ? (
        <AppText accessibilityLiveRegion="polite" kind="title1">
          Loading plants…
        </AppText>
      ) : model.rows ? (
        <>
          <AppText accessibilityLiveRegion="polite" kind="caption" color={theme.colors.inkMuted}>
            {model.count === 1 ? "1 plant" : `${model.count} plants`}
          </AppText>
          <View onLayout={onListLayout} style={styles.list}>
            {model.rows.map((row) => {
              const plant = filtered.find((item) => item.id === row.id);
              if (!plant) return null;
              return (
                <PlantRow
                  key={plant.id}
                  plant={plant}
                  meters={row.meters}
                  onLayout={onRowLayout(plant.id)}
                  onOpen={() => openPlantFromList(plant.id, order, "list")}
                />
              );
            })}
          </View>
          {model.count === 0 ? (
            <AppText>No plants match these filters. Clear a filter to see more.</AppText>
          ) : null}
        </>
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
});
