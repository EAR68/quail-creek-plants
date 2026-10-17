export const MAP_LOAD_TIMEOUT_MS = 8000;

export type MapLoadState = {
  loaded: boolean;
  failed: boolean;
  reason: string;
};

export type MapBridgeMessage = {
  type?: string;
  reason?: string;
  fatal?: boolean;
  message?: string;
  name?: string;
  level?: string;
};

export function initialMapLoad(): MapLoadState {
  return { loaded: false, failed: false, reason: "" };
}

/** A fatal bridge message, or silence past the load timeout, replaces the blank map. */
export function reduceMapMessage(state: MapLoadState, message: MapBridgeMessage): MapLoadState {
  if (message.type === "map-loaded") return { loaded: true, failed: false, reason: "" };
  if (state.loaded) return state;
  const fatal = message.type === "error" && (message.fatal === true || message.reason === "library" || message.reason === "webgl");
  if (!fatal) return state;
  return { loaded: false, failed: true, reason: message.reason || "error" };
}

export function reduceMapTimeout(state: MapLoadState): MapLoadState {
  if (state.loaded || state.failed) return state;
  return { loaded: false, failed: true, reason: "timeout" };
}
