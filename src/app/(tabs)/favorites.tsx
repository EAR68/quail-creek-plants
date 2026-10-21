import { useMemo } from "react";
import { StyleSheet, View } from "react-native";

import { LookCloserCard } from "@/components/LookCloserCard";
import { LocationDistanceBanner, PlantRow } from "@/components/PlantRow";
import { SavedPlantsNote } from "@/components/SavedPlantsNote";
import { Screen } from "@/components/Screen";
import { AppButton, AppText } from "@/components/ui";
import { closestMeters } from "@/data/distance";
import { firstLookCloser } from "@/data/lookCloser";
import { useCatalog, useFavorites, useUserLocation } from "@/state/AppState";
import { theme } from "@/theme/theme";

export default function FavoritesScreen() {
  const catalog = useCatalog();
  const { ids } = useFavorites();
  const { location } = useUserLocation();
  const month = new Date().getMonth() + 1;

  const saved = useMemo(
    () =>
      ids
        .map((id) => catalog.getPlant(id))
        .filter((plant): plant is NonNullable<typeof plant> => Boolean(plant)),
    [catalog, ids],
  );
  const closer = firstLookCloser(saved, month);

  return (
    <Screen
      landmark="My Favorites"
      refreshing={catalog.refreshing}
      onRefresh={catalog.staging ? () => void catalog.refresh() : undefined}
    >
      <SavedPlantsNote />
      <AppText kind="title1" accessibilityRole="header">
        My Favorites
      </AppText>
      <AppText kind="caption" color={theme.colors.inkMuted}>
        {saved.length === 1 ? "1 saved plant" : `${saved.length} saved plants`}
      </AppText>
      {saved.length === 0 ? (
        <AppText>
          You have not saved a plant yet. Open a plant and tap Save. Saved plants stay on this phone.
          There is no account.
        </AppText>
      ) : (
        <View style={styles.list}>
          {location ? null : <LocationDistanceBanner />}
          {saved.map((plant) => (
            <PlantRow
              key={plant.id}
              plant={plant}
              meters={location ? closestMeters(location, plant.locations) : undefined}
            />
          ))}
        </View>
      )}
      {closer ? <LookCloserCard plant={closer.plant} prompt={closer.prompt} month={month} /> : null}
      <AppButton
        label="🗺️ Show favorites on map"
        href={{ pathname: "/map", params: { saved: "1" } }}
        tone="secondary"
        accessibilityLabel="Show favorites on map"
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: theme.space.md,
  },
});
