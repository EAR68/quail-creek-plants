export const FALLBACK_COPY =
  "The map needs an internet connection. Check your Wi-Fi or data, and it will load automatically.";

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
};

/**
 * While the fallback is up, the title stays and the other map controls hide.
 * The card is centered when it fits. At large text it can grow past the screen,
 * and then the column scrolls.
 */
export function mapFallbackLayout(input: {
  fontScale: number;
  viewportHeight: number;
  topInset?: number;
  bottomInset?: number;
  contentWidth?: number;
}): MapFallbackLayout {
  const scale = Math.max(0.85, input.fontScale || 1);
  const width = Math.max(160, (input.contentWidth ?? 360) - 64);
  const font = 25 * scale;
  const line = 32 * scale;
  const charsPerLine = Math.max(8, Math.floor(width / (font * 0.52)));
  const lines = Math.max(1, Math.ceil(FALLBACK_COPY.length / charsPerLine));
  const message = lines * line;
  const button = Math.max(72, 56 * scale);
  const card = Math.round(message + button * 2 + 16 * scale + 48);
  const title = 36 * scale;
  const space = Math.round(
    input.viewportHeight - (input.topInset ?? 0) - (input.bottomInset ?? 72) - title - 16,
  );
  const scroll = card > space;
  return {
    showTitle: true,
    showCenter: false,
    showFilters: false,
    showZoom: false,
    showFixture: false,
    showOverlayList: false,
    card,
    space,
    scroll,
    centered: !scroll,
  };
}
