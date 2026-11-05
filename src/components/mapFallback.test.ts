import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  MAP_COULDNT_HEADING,
  OFFLINE_BODY,
  OFFLINE_HEADING,
  OFFLINE_SHOW_LIST,
  OFFLINE_TEXT_BREAK,
  OFFLINE_TRY_A11Y,
  OFFLINE_TRY_AGAIN,
  mapFailureCopy,
  mapFallbackLayout,
  offlineLines,
} from "@/components/mapFallback";
import { theme } from "@/theme/theme";

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 390, height: 600 },
] as const;
const SCALES = [1, 1.5, 2] as const;

describe("map failure copy", () => {
  it("says the map needs internet only for a real network failure", () => {
    expect(mapFailureCopy({ reason: "offline", nativeOffline: true }).heading).toBe("The map needs internet");
    expect(mapFailureCopy({ reason: "webview", code: -2, description: "net::ERR_NAME_NOT_RESOLVED" }).heading).toBe(
      "The map needs internet",
    );
    expect(mapFailureCopy({ reason: "webview", code: -6 }).heading).toBe("The map needs internet");
    expect(mapFailureCopy({ reason: "webview", code: -8 }).network).toBe(true);

    const stalled = mapFailureCopy({ reason: "timeout", nativeOffline: false });
    expect(stalled.heading).toBe(MAP_COULDNT_HEADING);
    expect(stalled.heading).toBe("The map couldn't load. Tap Try again.");
    expect(stalled.body).not.toContain("needs internet");
    expect(mapFailureCopy({ reason: "webgl" }).network).toBe(false);
    expect(mapFailureCopy({ reason: "webview", code: -1, description: "net::ERR_FAILED" }).network).toBe(false);

    const card = readFileSync(new URL("./OfflineMapCard.tsx", import.meta.url), "utf8");
    expect(card).toContain("OFFLINE_TRY_A11Y");
    expect(card).toContain("{body}");
    const canvas = readFileSync(new URL("./MapCanvas.tsx", import.meta.url), "utf8");
    expect(canvas).toContain("console.warn(webViewErrorLine(");
    expect(canvas).not.toMatch(/if\s*\(\s*__DEV__\s*\)[\s\S]{0,120}webViewErrorLine/);
  });
});

describe("map fallback layout", () => {
  it("uses a heading, a body, and Show plant list above Try again", () => {
    expect(OFFLINE_HEADING).toBe("The map needs internet");
    expect(OFFLINE_BODY).toBe(
      "Check your Wi-Fi or data. The map will load by itself once you're connected. The plant list works without internet.",
    );
    expect(OFFLINE_SHOW_LIST).toBe("Show plant list");
    expect(OFFLINE_TRY_AGAIN).toBe("Try again");
    expect(OFFLINE_TRY_A11Y).toBe("Try the map again");
    expect(`${OFFLINE_HEADING} ${OFFLINE_BODY}`).not.toContain("automatically");
  });

  it("keeps whole words together on Android, iOS, and web", () => {
    expect(OFFLINE_TEXT_BREAK.textBreakStrategy).toBe("simple");
    expect(OFFLINE_TEXT_BREAK.android_hyphenationFrequency).toBe("none");
    expect(OFFLINE_TEXT_BREAK.lineBreakStrategyIOS).toBe("none");
    expect(OFFLINE_TEXT_BREAK.hyphens).toBe("none");
    expect(OFFLINE_TEXT_BREAK.wordBreak).toBe("normal");
    for (const text of [OFFLINE_HEADING, OFFLINE_BODY, OFFLINE_SHOW_LIST]) {
      const lines = offlineLines(text, 50, 280);
      expect(lines.join(" ")).toBe(text);
      for (const line of lines) {
        expect(line.endsWith("-")).toBe(false);
        expect(text.includes(line)).toBe(true);
      }
    }
  });

  it("keeps both buttons fully above the tab bar at every phone size and text size", () => {
    expect(theme.size.minTap).toBeGreaterThanOrEqual(48);
    for (const viewport of VIEWPORTS) {
      for (const fontScale of SCALES) {
        const layout = mapFallbackLayout({
          fontScale,
          viewportWidth: viewport.width,
          viewportHeight: viewport.height,
          topInset: 12,
          bottomInset: 0,
          tabBar: theme.size.tabBar,
        });
        expect(layout.showCenter).toBe(false);
        expect(layout.showFilters).toBe(false);
        expect(layout.showZoom).toBe(false);
        expect(layout.showFixture).toBe(false);
        expect(layout.showOverlayList).toBe(false);
        const buttons = [layout.buttons.showList, layout.buttons.tryAgain];
        for (const rect of buttons) {
          expect(rect.top).toBeGreaterThanOrEqual(0);
          expect(rect.bottom).toBeLessThanOrEqual(layout.tabBarTop);
          expect(rect.bottom).toBeLessThanOrEqual(viewport.height);
          expect(rect.left).toBeGreaterThanOrEqual(0);
          expect(rect.right).toBeLessThanOrEqual(viewport.width);
          expect(rect.bottom - rect.top).toBeGreaterThanOrEqual(48);
        }
        expect(layout.buttons.showList.bottom).toBeLessThanOrEqual(layout.buttons.tryAgain.top);
        expect(layout.buttons.tryAgain.top).toBeGreaterThanOrEqual(layout.buttons.showList.bottom);
      }
    }
  });
});
