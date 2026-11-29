import { distanceLabel, type LatLon } from "@/data/distance";
import { dailyFactEntries, stableFactOfTheDay, stableFactRoster, type DailyFact } from "@/data/dailyFact";
import { plantNamedOnCard } from "@/data/factCardOpen";
import { sortByDistance } from "@/data/nearby";
import type { PlantView } from "@/data/types";

export const HOME_LOADING_LABEL = "Loading plants…";

export type HomeScreenRow = {
  id: string;
  meters: number | undefined;
  distance: string | undefined;
};

export type HomeScreenModel = {
  loading: boolean;
  loadingLabel: string;
  count: number | null;
  rows: readonly HomeScreenRow[] | null;
  fact: DailyFact | undefined;
  factCount: number;
  seePlantId: string | null;
};

/**
 * Rows and the count wait for a settled catalog and a settled location.
 * The fact comes from the stable day key, so a catalog swap cannot change it.
 */
export function homeScreenModel(input: {
  catalogReady: boolean;
  plants: readonly PlantView[];
  catalogPlants?: readonly PlantView[];
  listReady: boolean;
  origin: LatLon | null;
  date: Date;
  factOffset?: number;
}): HomeScreenModel {
  const fact = stableFactOfTheDay(input.date, input.factOffset ?? 0);
  const factCount = dailyFactEntries(stableFactRoster()).length;
  const loading = !input.catalogReady || !input.listReady;
  const named = !loading && fact ? plantNamedOnCard(fact, input.catalogPlants ?? input.plants) : undefined;
  if (loading) {
    return {
      loading: true,
      loadingLabel: HOME_LOADING_LABEL,
      count: null,
      rows: null,
      fact,
      factCount,
      seePlantId: null,
    };
  }
  const rows = sortByDistance(input.plants, input.origin).map((row) => ({
    id: row.plant.id,
    meters: input.origin && row.meters !== undefined ? row.meters : undefined,
    distance: input.origin && row.meters !== undefined ? distanceLabel(row.meters) : undefined,
  }));
  return {
    loading: false,
    loadingLabel: HOME_LOADING_LABEL,
    count: rows.length,
    rows,
    fact,
    factCount,
    seePlantId: named?.id ?? null,
  };
}
