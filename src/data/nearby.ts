import { closestMeters, type LatLon } from "@/data/distance";

type NamedPlace = {
  commonName: string;
  locations: readonly LatLon[];
};

export type NearbyRow<T> = {
  plant: T;
  meters: number | undefined;
};

/** Closest first. Plants with no pin sort by name at the end. Without GPS, sort by name. */
export function sortByDistance<T extends NamedPlace>(
  plants: readonly T[],
  origin: LatLon | null,
): NearbyRow<T>[] {
  const rows = plants.map((plant) => ({
    plant,
    meters: origin ? closestMeters(origin, plant.locations) : undefined,
  }));
  rows.sort((a, b) => {
    if (a.meters === undefined && b.meters === undefined) {
      return a.plant.commonName.localeCompare(b.plant.commonName, "en");
    }
    if (a.meters === undefined) return 1;
    if (b.meters === undefined) return -1;
    return a.meters - b.meters || a.plant.commonName.localeCompare(b.plant.commonName, "en");
  });
  return rows;
}
