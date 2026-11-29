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

/**
 * encodeURIComponent leaves "(" and ")" raw. Expo Router then treats the path
 * segment as a route group and stores the route as "/plant", dropping the id.
 */
export function encodeRouteQuery(value: string): string {
  return encodeURIComponent(value).replace(/\(/g, "%28").replace(/\)/g, "%29");
}

export function plantDetailsHref(id: string, commonName?: string): string {
  const path = `/plant/${encodeURIComponent(id)}`;
  const name = commonName?.trim();
  if (!name) return path;
  return `${path}?name=${encodeRouteQuery(name)}`;
}

export function openPlantDetails(id: string, commonName?: string): void {
  clearPlantSession();
  if (typeof __DEV__ !== "undefined" && __DEV__) console.warn("[map]", "more-details-press " + id);
  router.push(plantDetailsHref(id, commonName) as Href);
}

/** Snapshot the list on screen, then open the plant. Later GPS sorts do not change this visit. */
export function openPlantFromList(
  id: string,
  ids: readonly string[],
  source: PlantTrailSource,
  spot?: number | null,
): void {
  const session = beginPlantSession(ids, source);
  rememberReturnPlant(id);
  const params: { id: string; trail: string; spot?: string } = { id, trail: session.token };
  if (spot && spot > 0) params.spot = String(spot);
  router.push({ pathname: "/plant/[id]", params });
}
