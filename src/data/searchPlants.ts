import Fuse from "fuse.js";

import type { PlantView } from "@/data/types";

/**
 * Search common names, other names, and scientific names.
 * A few wrong letters are fine.
 */

type SearchRow = {
  plant: PlantView;
  commonName: string;
  otherNames: string;
  scientificName: string;
};

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function searchPlants(plants: readonly PlantView[], query: string): PlantView[] {
  const normalized = normalizeSearchText(query);
  if (normalized.length < 2) return [];

  const rows: SearchRow[] = plants.map((plant) => ({
    plant,
    commonName: normalizeSearchText(plant.commonName),
    otherNames: normalizeSearchText(plant.otherNames.join(" ")),
    scientificName: normalizeSearchText(plant.scientificName ?? ""),
  }));

  const fuse = new Fuse(rows, {
    keys: [
      { name: "commonName", weight: 0.5 },
      { name: "otherNames", weight: 0.3 },
      { name: "scientificName", weight: 0.2 },
    ],
    threshold: 0.4,
    ignoreLocation: true,
    minMatchCharLength: 2,
    includeScore: true,
  });

  return fuse.search(normalized).map((result) => result.item.plant);
}
