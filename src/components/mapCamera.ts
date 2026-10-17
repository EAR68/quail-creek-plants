export type MapViewSnapshot = {
  longitude: number;
  latitude: number;
  zoom: number;
  bearing: number;
  pitch: number;
};

/** Keep the view from before the pin was opened. A later selection does not replace it. */
export function rememberMapView(
  saved: MapViewSnapshot | null,
  current: MapViewSnapshot,
): MapViewSnapshot {
  return saved ?? current;
}

/** Close and Collapse both return to that saved view. */
export function viewAfterPinDismiss(saved: MapViewSnapshot | null): MapViewSnapshot | null {
  return saved;
}
