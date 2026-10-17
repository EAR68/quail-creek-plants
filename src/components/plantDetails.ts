import { router, type Href } from "expo-router";

/** Above the hardware map WebView, so Android hit-tests the card instead of the page underneath. */
export const pinCardLayer = {
  zIndex: 9,
  elevation: 16,
} as const;

export function plantDetailsPath(id: string): Href {
  return `/plant/${encodeURIComponent(id)}`;
}

export function openPlantDetails(id: string): void {
  if (typeof __DEV__ !== "undefined" && __DEV__) console.warn("[map]", "more-details-press " + id);
  router.push(plantDetailsPath(id));
}
