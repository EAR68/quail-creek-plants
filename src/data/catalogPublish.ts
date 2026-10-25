import type { PlantView } from "@/data/types";

/** How long a cold start waits for staging before the bundled catalog may appear. */
export const STAGING_CATALOG_WAIT_MS = 10_000;

export type CatalogPublish = {
  ready: boolean;
  plants: readonly PlantView[];
  savedNote: boolean;
  /** Shown only after staging fails or the wait ends. */
  fallback: readonly PlantView[];
};

export type CatalogPublishEvent =
  | { type: "resolved"; plants: readonly PlantView[]; savedNote: boolean }
  | { type: "failure" }
  | { type: "timeout" };

export function initialCatalogPublish(staging: boolean, bundled: readonly PlantView[]): CatalogPublish {
  if (!staging) return { ready: true, plants: bundled, savedNote: false, fallback: bundled };
  return { ready: false, plants: [], savedNote: false, fallback: bundled };
}

/** Bundled plants stay hidden while a staging load is in flight. */
export function reduceCatalogPublish(state: CatalogPublish, event: CatalogPublishEvent): CatalogPublish {
  switch (event.type) {
    case "resolved":
      return { ...state, ready: true, plants: event.plants, savedNote: event.savedNote };
    case "timeout":
      if (state.ready) return state;
      return { ...state, ready: true, plants: state.fallback, savedNote: true };
    case "failure":
      return { ...state, ready: true, plants: state.fallback, savedNote: true };
    default:
      return state;
  }
}
