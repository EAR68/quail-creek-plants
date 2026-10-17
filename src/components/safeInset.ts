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

/**
 * Camera padding so fitted and recentered pins sit clear of the controls
 * drawn over the map: the title and Center on me across the top, Show list
 * and Filters down the left, In/Out on the right, and the tab bar below.
 */
export function mapPadding(chrome: { titleTop?: number; zoomTop?: number; rightInset?: number }) {
  const titleTop = Math.max(0, Math.round(Number(chrome.titleTop) || 0));
  const zoomTop = Math.max(0, Math.round(Number(chrome.zoomTop) || titleTop + 76));
  const rightInset = Math.max(0, Math.round(Number(chrome.rightInset) || 0));
  const pinRadius = 24;
  const gap = 8;
  const zoomStack = 96;
  const belowTitle = titleTop + 56 + pinRadius + gap;
  const belowZoom = zoomTop + zoomStack + pinRadius + gap;
  return {
    top: Math.max(belowTitle, belowZoom),
    left: 196,
    right: rightInset + 48 + pinRadius + gap,
    bottom: 72 + pinRadius + gap,
  };
}
