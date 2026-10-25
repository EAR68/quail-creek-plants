import type { PlantView } from "@/data/types";

/**
 * The plant whose name is on the fact card.
 * A staging id that is missing from the saved catalog still resolves by that exact name.
 * An id left over from a rotated fact does not win when its name is different.
 * A shorter similar name, or the first saved plant, is not a match.
 */
export function plantNamedOnCard(
  fact: { plantId: string; commonName: string },
  catalog: readonly PlantView[],
): PlantView | undefined {
  const name = fact.commonName.trim();
  const byId = catalog.find((plant) => plant.id === fact.plantId);
  if (!name) return byId;
  if (byId && byId.commonName.trim() === name) return byId;
  return catalog.find((plant) => plant.commonName.trim() === name);
}
