import { compilePageFunction, mapPaddingSource } from "@/components/mapPageScript";
import { NORMAL_CONTROLS_RIGHT } from "@/components/toolRow";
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
 * Title and Center on me stack. Show list and Filters share the next row.
 * `gearGap` drops In/Out below a control in the top-right. Only Expo Go
 * and other dev builds need that gap.
 */
const TITLE_BLOCK = 48;
const CENTER_BLOCK = 96;
const TOOL_BLOCK = 56;
const STACK_GAP = 8;

/** The 56px In/Out shift clears Expo Go's dev gear. Store builds leave it out. */
export function androidZoomShift(input: {
  platform: string;
  dev: boolean;
  executionEnvironment?: string | null;
}): number {
  if (input.platform !== "android") return 0;
  if (input.dev || input.executionEnvironment === "storeClient") return 56;
  return 0;
}

export function mapChrome(safeTop: number, gearGap = 0): MapChrome {
  const top = Math.max(0, Math.round(safeTop));
  const extra = Math.max(0, Math.round(gearGap));
  const titleTop = top + 12;
  const stack = TITLE_BLOCK + STACK_GAP + CENTER_BLOCK + STACK_GAP + TOOL_BLOCK;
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

export type ControlRect = {
  name: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** The buttons drawn over the map. Pins and clusters should stay outside these. */
export function mapControlRects(
  chrome: MapChrome,
  viewport: { width: number; height: number },
  sheetHeight = 0,
): ControlRect[] {
  const columnLeft = 16;
  const columnWidth = NORMAL_CONTROLS_RIGHT - columnLeft;
  const titleTop = chrome.titleTop;
  const centerTop = titleTop + TITLE_BLOCK + STACK_GAP;
  const listTop = centerTop + CENTER_BLOCK + STACK_GAP;
  const toolWidth = Math.floor((columnWidth - STACK_GAP) / 2);
  const zoomWidth = 48;
  const rects: ControlRect[] = [
    { name: "title", left: columnLeft, top: titleTop, right: columnLeft + columnWidth, bottom: titleTop + TITLE_BLOCK },
    { name: "center", left: columnLeft, top: centerTop, right: columnLeft + columnWidth, bottom: centerTop + CENTER_BLOCK },
    { name: "list", left: columnLeft, top: listTop, right: columnLeft + toolWidth, bottom: listTop + TOOL_BLOCK },
    {
      name: "filters",
      left: columnLeft + toolWidth + STACK_GAP,
      top: listTop,
      right: columnLeft + columnWidth,
      bottom: listTop + TOOL_BLOCK,
    },
    {
      name: "zoom",
      left: viewport.width - chrome.rightInset - zoomWidth,
      top: chrome.zoomTop,
      right: viewport.width - chrome.rightInset,
      bottom: chrome.zoomTop + zoomWidth * 2,
    },
  ];
  if (sheetHeight > 0) {
    rects.push({
      name: "sheet",
      left: 0,
      top: viewport.height - sheetHeight,
      right: viewport.width,
      bottom: viewport.height,
    });
  }
  return rects;
}

export type MapControlBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** Chrome sent into the map. controlRects are the real buttons, not the camera padding. */
export type MapChromePayload = {
  [key: string]: number | MapControlBox[] | undefined;
  controlRects?: MapControlBox[];
};

export type MapPaddingChrome = {
  titleTop?: number;
  zoomTop?: number;
  rightInset?: number;
  toolsTop?: number;
  /** Height of the open plant card. Included in the bottom inset while it covers the map. */
  sheetHeight?: number;
  /** Phone text size. 2 means 200%. The plant name on the map grows with it. */
  fontScale?: number;
  /** Right edge of the control column. Pins stay to the right of this. */
  controlsRight?: number;
};

/**
 * Camera padding so fitted and recentered pins sit clear of the controls
 * drawn over the map: the title and Center on me across the top, Show list
 * and Filters down the left, In/Out on the right, the tab bar, and the open
 * plant card. An open card clears the focused pin, its name, and a small gap.
 * The WebView runs mapPaddingSource. This is that same function.
 */
export const mapPadding = compilePageFunction<
  (chrome: MapPaddingChrome) => { top: number; left: number; right: number; bottom: number }
>(mapPaddingSource, "mapPadding");
