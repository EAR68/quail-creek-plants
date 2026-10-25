import { router, type Href } from "expo-router";

import { beginPlantSession, clearPlantSession, rememberReturnPlant, type PlantTrailSource } from "@/data/plantSwipe";

/** Above the hardware map WebView, so Android hit-tests the card instead of the page underneath. */
export const pinCardLayer = {
  zIndex: 9,
  elevation: 16,
} as const;

export function plantDetailsPath(id: string): Href {
  return `/plant/${encodeURIComponent(id)}`;
}

export function openPlantDetails(id: string, commonName?: string): void {
  clearPlantSession();
  if (typeof __DEV__ !== "undefined" && __DEV__) console.warn("[map]", "more-details-press " + id);
  if (commonName) {
    router.push({ pathname: "/plant/[id]", params: { id, name: commonName } });
    return;
  }
  router.push(plantDetailsPath(id));
}

/** Snapshot the list on screen, then open the plant. Later GPS sorts do not change this visit. */
export function openPlantFromList(id: string, ids: readonly string[], source: PlantTrailSource): void {
  const session = beginPlantSession(ids, source);
  rememberReturnPlant(id);
  router.push({ pathname: "/plant/[id]", params: { id, trail: session.token } });
}
