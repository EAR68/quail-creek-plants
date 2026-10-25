import type { PlantView } from "@/data/types";

/**
 * The catalog plant for this fact.
 * The id and the name on the card must be the same plant.
 * A missing id is not filled in from the name, the first plant, or a similar name.
 */
export function plantNamedOnCard(
  fact: { plantId: string; commonName: string },
  catalog: readonly PlantView[],
): PlantView | undefined {
  const plant = catalog.find((item) => item.id === fact.plantId);
  if (!plant) return undefined;
  const name = fact.commonName.trim();
  if (name && plant.commonName.trim() !== name) return undefined;
  return plant;
}
