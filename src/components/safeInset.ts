import { theme } from "@/theme/theme";

export type MapChrome = {
  statusBottom: number;
  titleTop: number;
  toolsTop: number;
  toolsHeight: number;
  zoomTop: number;
  rightInset: number;
};

/**
 * Positions for the controls drawn over the map.
 * `gearGap` leaves room for a button that sits on the top-right of the map,
 * such as the Expo Go dev menu on Android.
 */
export function mapChrome(safeTop: number, gearGap = 0): MapChrome {
  const top = Math.max(0, Math.round(safeTop));
  const extra = Math.max(0, Math.round(gearGap));
  return {
    statusBottom: top,
    titleTop: top + 12,
    toolsTop: top + 84,
    toolsHeight: 104,
    zoomTop: top + 88 + extra,
    rightInset: 8,
  };
}

/** Space under the last list row so it can scroll clear of the tab bar and the home indicator. */
export function listBottomPad(bottomInset: number): number {
  return theme.size.tabBar + Math.max(bottomInset || 0, theme.space.md);
}
