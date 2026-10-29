export const OFFLINE_HEADING = "The map needs internet";
export const MAP_COULDNT_HEADING = "The map couldn't load. Tap Try again.";
export const MAP_COULDNT_BODY = "The plant list still works without the map.";
export const OFFLINE_BODY =
  "Check your Wi-Fi or data. The map will load by itself once you're connected. The plant list works without internet.";
export const OFFLINE_SHOW_LIST = "Show plant list";
export const OFFLINE_TRY_AGAIN = "Try again";
export const OFFLINE_TRY_A11Y = "Try the map again";

const NETWORK_WEBVIEW_CODES = new Set([-2, -6, -7, -8, -11]);

/** Internet copy is only for a real outage. Other failures get their own sentence and the same Try again button. */
export function mapFailureCopy(input: {
  reason: string;
  code?: number;
  description?: string;
  nativeOffline?: boolean;
}): { heading: string; body: string; network: boolean } {
  const description = `${input.description ?? ""} ${input.reason}`.toLowerCase();
  const networkCode = input.code != null && NETWORK_WEBVIEW_CODES.has(input.code);
  const networkText = /err_internet_disconnected|err_name_not_resolved|err_connection_|err_timed_out|err_address_unreach|err_network_changed/.test(
    description,
  );
  const network = input.nativeOffline === true || input.reason === "offline" || networkCode || networkText;
  if (network) return { heading: OFFLINE_HEADING, body: OFFLINE_BODY, network: true };
  return { heading: MAP_COULDNT_HEADING, body: MAP_COULDNT_BODY, network: false };
}

/** Android breaks on spaces only, iOS does not hyphenate, and web keeps the same rule. */
export const OFFLINE_TEXT_BREAK = {
  textBreakStrategy: "simple",
  android_hyphenationFrequency: "none",
  lineBreakStrategyIOS: "none",
  hyphens: "none",
  wordBreak: "normal",
} as const;

const CHAR = 0.55;
const GUTTER = 16;
const CARD_PAD = 16;
const BORDER = 2;
const GAP = 12;
const BOTTOM_GAP = 8;

export type FallbackRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type MapFallbackLayout = {
  showTitle: boolean;
  showCenter: boolean;
  showFilters: boolean;
  showZoom: boolean;
  showFixture: boolean;
  showOverlayList: boolean;
  card: number;
  space: number;
  scroll: boolean;
  centered: boolean;
  tabBarTop: number;
  buttons: {
    showList: FallbackRect;
    tryAgain: FallbackRect;
  };
};

/** Wrap on spaces. A line never ends with a broken word. */
export function offlineLines(text: string, fontSize: number, width: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current: string[] = [];
  let used = 0;
  const unit = Math.max(1, fontSize) * CHAR;
  const room = Math.max(unit, width);
  for (const word of words) {
    const wordWidth = Math.max(unit, word.length * unit);
    const gap = current.length ? unit : 0;
    if (current.length && used + gap + wordWidth > room) {
      lines.push(current.join(" "));
      current = [word];
      used = wordWidth;
    } else {
      current.push(word);
      used += gap + wordWidth;
    }
  }
  if (current.length) lines.push(current.join(" "));
  return lines.length ? lines : [""];
}

function buttonHeight(label: string, scale: number, textWidth: number): number {
  const font = 20 * scale;
  const line = 30 * scale;
  const lines = offlineLines(label, font, textWidth).length;
  return Math.max(72, Math.ceil(lines * line + 24));
}

/**
 * The heading and body can scroll. Show plant list and Try again stay in the
 * card, above the tab bar, at every text size the release checks.
 */
export function mapFallbackLayout(input: {
  fontScale: number;
  viewportHeight: number;
  viewportWidth?: number;
  contentWidth?: number;
  topInset?: number;
  bottomInset?: number;
  tabBar?: number;
  heading?: string;
  body?: string;
}): MapFallbackLayout {
  const scale = Math.max(0.85, input.fontScale || 1);
  const width = input.viewportWidth ?? input.contentWidth ?? 390;
  const tabBar = input.tabBar ?? 72;
  const tabBarTop = input.viewportHeight - tabBar - (input.bottomInset ?? 0);
  const topInset = input.topInset ?? 12;
  const inner = Math.max(80, width - GUTTER * 2 - CARD_PAD * 2 - BORDER * 2);
  const headingLine = 32 * scale;
  const bodyLine = 28 * scale;
  const heading = offlineLines(input.heading ?? OFFLINE_HEADING, 25 * scale, inner);
  const body = offlineLines(input.body ?? OFFLINE_BODY, 18 * scale, inner);
  const textHeight = heading.length * headingLine + GAP + body.length * bodyLine;
  const labelWidth = Math.max(40, inner - 32);
  const showH = buttonHeight(OFFLINE_SHOW_LIST, scale, labelWidth);
  const tryH = buttonHeight(OFFLINE_TRY_AGAIN, scale, labelWidth);
  const dock = showH + GAP + tryH;
  const chrome = CARD_PAD * 2 + BORDER * 2 + GAP;
  const content = textHeight + dock + chrome;
  const available = Math.max(0, tabBarTop - topInset - BOTTOM_GAP);
  const scroll = content > available;
  const cardHeight = scroll ? available : content;
  const cardTop = scroll ? topInset : topInset + Math.max(0, (available - cardHeight) / 2);
  const cardBottom = Math.min(cardTop + cardHeight, tabBarTop - BOTTOM_GAP);
  const left = GUTTER + BORDER + CARD_PAD;
  const right = width - GUTTER - BORDER - CARD_PAD;
  const tryBottom = cardBottom - CARD_PAD - BORDER;
  const tryTop = tryBottom - tryH;
  const showBottom = tryTop - GAP;
  const showTop = showBottom - showH;
  return {
    showTitle: true,
    showCenter: false,
    showFilters: false,
    showZoom: false,
    showFixture: false,
    showOverlayList: false,
    card: Math.round(cardHeight),
    space: Math.round(available),
    scroll,
    centered: !scroll,
    tabBarTop,
    buttons: {
      showList: { left, top: showTop, right, bottom: showBottom },
      tryAgain: { left, top: tryTop, right, bottom: tryBottom },
    },
  };
}
