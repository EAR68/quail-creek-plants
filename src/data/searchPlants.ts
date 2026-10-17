import type { PlantView } from "@/data/types";

/**
 * Search common names, other names, and scientific names.
 * A query matches when every word is a substring or prefix of a name word,
 * or the name word is a prefix of the query (so "lady's" still finds "Lady").
 * Descriptions are not searched, and a stray similar word is not a match.
 */

export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function nameText(plant: PlantView): string {
  return normalizeSearchText([plant.commonName, plant.scientificName ?? "", ...plant.otherNames].join(" "));
}

function tokenHit(queryToken: string, nameToken: string): boolean {
  if (nameToken.includes(queryToken)) return true;
  return nameToken.length >= 3 && queryToken.startsWith(nameToken);
}

/** True when every query word matches a common, other, or scientific name word. */
export function nameMatchesQuery(name: string, query: string): boolean {
  const queryTokens = query.split(" ").filter(Boolean);
  const nameTokens = name.split(" ").filter(Boolean);
  if (queryTokens.length === 0 || nameTokens.length === 0) return false;
  return queryTokens.every((queryToken) => nameTokens.some((nameToken) => tokenHit(queryToken, nameToken)));
}

export function searchPlants(plants: readonly PlantView[], query: string): PlantView[] {
  const normalized = normalizeSearchText(query);
  if (normalized.length < 2) return [];
  return plants.filter((plant) => nameMatchesQuery(nameText(plant), normalized));
}
