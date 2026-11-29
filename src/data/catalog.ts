import raw from "../../catalog/plants.json";

import { adaptCatalog } from "@/data/adaptPlant";
import type { PlantView } from "@/data/types";

export const bundledCatalogRecords = raw as unknown[];

export const plants: PlantView[] = adaptCatalog(raw);

const byId = new Map(plants.map((plant) => [plant.id, plant]));

export function getPlant(id: string): PlantView | undefined {
  return byId.get(id);
}
