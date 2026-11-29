export const MAP_LOAD_TIMEOUT_MS = 8000;
/** While the phone is online, a blank map is reloaded this many times before the offline card. */
export const MAP_ONLINE_RETRIES = 2;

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
  description?: string;
  code?: number;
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

/**
 * A fatal message or the load timeout would replace the map.
 * While the native network still says online, keep the current map and retry instead.
 */
export function decideMapFailure(
  state: MapLoadState,
  input: {
    kind: "message" | "timeout";
    message?: MapBridgeMessage;
    nativeOnline: boolean;
    retriesUsed: number;
  },
): { state: MapLoadState; retry: boolean } {
  if (input.kind === "timeout") {
    if (state.loaded || state.failed) return { state, retry: false };
    if (input.nativeOnline && input.retriesUsed < MAP_ONLINE_RETRIES) return { state, retry: true };
    return { state: reduceMapTimeout(state), retry: false };
  }
  const next = reduceMapMessage(state, input.message ?? {});
  if (next.failed && !state.failed && input.nativeOnline && input.retriesUsed < MAP_ONLINE_RETRIES) {
    return { state, retry: true };
  }
  return { state: next, retry: false };
}

export function webViewErrorLine(
  kind: "error" | "http",
  input: { code?: number; description?: string; url?: string },
): string {
  return `QC.Map webview ${kind} code=${input.code ?? ""} description=${input.description ?? ""} url=${input.url ?? ""}`;
}

export function reduceMapTimeout(state: MapLoadState): MapLoadState {
  if (state.loaded || state.failed) return state;
  return { loaded: false, failed: true, reason: "timeout" };
}

/** Metro line for a bridge message. map-loaded is not a milestone, so it needs its own line. */
export function mapLogLine(message: MapBridgeMessage): string {
  if (message.type === "log" || message.type === "milestone") return message.message || message.name || "";
  if (message.type === "map-loaded") return message.message || "map-loaded";
  if (message.type === "error") return message.reason || "error";
  return "";
}
