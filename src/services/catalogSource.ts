import { getPlant, plants } from "@/data/catalog";
import type { PlantView } from "@/data/types";

/**
 * Where plant facts come from.
 * Version 1 reads the bundled catalog. A later version can replace this
 * with a remote list that returns the same PlantView shape.
 */
export interface CatalogSource {
  listPlants(): readonly PlantView[];
  getPlant(id: string): PlantView | undefined;
}

export const bundledCatalog: CatalogSource = {
  listPlants: () => plants,
  getPlant,
};
