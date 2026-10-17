import { compilePageFunction, mapPaddingSource } from "@/components/mapPageScript";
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

export type MapPaddingChrome = {
  titleTop?: number;
  zoomTop?: number;
  rightInset?: number;
  toolsTop?: number;
  /** Height of the open plant card. Included in the bottom inset while it covers the map. */
  sheetHeight?: number;
};

/**
 * Camera padding so fitted and recentered pins sit clear of the controls
 * drawn over the map: the title and Center on me across the top, Show list
 * and Filters down the left, In/Out on the right, the tab bar, and the open
 * plant card. The WebView runs mapPaddingSource. This is that same function.
 */
export const mapPadding = compilePageFunction<
  (chrome: MapPaddingChrome) => { top: number; left: number; right: number; bottom: number }
>(mapPaddingSource, "mapPadding");
