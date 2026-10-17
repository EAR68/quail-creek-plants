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
 * Title, Center on me, Show list, and Filters stack in one column.
 * The extra height lets Center on me wrap at large text without covering
 * the buttons under it. `gearGap` drops the zoom buttons below a control
 * in the top-right, such as the Expo Go dev menu on Android.
 */
const TITLE_BLOCK = 48;
const CENTER_BLOCK = 96;
const TOOL_BLOCK = 56;
const STACK_GAP = 8;

export function mapChrome(safeTop: number, gearGap = 0): MapChrome {
  const top = Math.max(0, Math.round(safeTop));
  const extra = Math.max(0, Math.round(gearGap));
  const titleTop = top + 12;
  const stack = TITLE_BLOCK + STACK_GAP + CENTER_BLOCK + STACK_GAP + TOOL_BLOCK + STACK_GAP + TOOL_BLOCK;
  return {
    statusBottom: top,
    titleTop,
    toolsTop: titleTop + stack + STACK_GAP,
    toolsHeight: 0,
    zoomTop: titleTop + extra,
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
export function mapPadding(chrome: {
  titleTop?: number;
  zoomTop?: number;
  rightInset?: number;
  toolsTop?: number;
}) {
  const titleTop = Math.max(0, Math.round(Number(chrome.titleTop) || 0));
  const zoomTop = Math.max(0, Math.round(Number(chrome.zoomTop) || titleTop));
  const rightInset = Math.max(0, Math.round(Number(chrome.rightInset) || 0));
  const toolsTop = Math.max(0, Math.round(Number(chrome.toolsTop) || titleTop + 280));
  const pinRadius = 24;
  const gap = 8;
  const zoomStack = 96;
  const belowControls = toolsTop + pinRadius + gap;
  const belowZoom = zoomTop + zoomStack + pinRadius + gap;
  return {
    top: Math.max(belowControls, belowZoom, titleTop + 56 + pinRadius + gap),
    left: 216,
    right: rightInset + 48 + pinRadius + gap,
    bottom: 72 + pinRadius + gap,
  };
}
