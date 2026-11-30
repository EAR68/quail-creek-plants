import { describe, expect, it } from "vitest";

import {
  FIELD_CARD_MIN_GAP,
  fieldCardChrome,
  fieldCardMaxHeight,
  moveArrowLayout,
  movePanelHeight,
  moveStripMinHeight,
  scaleAtLeast,
  stepChipLabel,
} from "@/data/fieldCheck";
import { fieldCardToolRow, toolRowLayout } from "@/components/toolRow";

// QA's emulator: 1080x1920 at 420 dpi = 411x731 dp, status bar 24, Field check bar ~64.
const QA = { screenHeight: 731, topChrome: 24 + 64 };

describe("VC52-01: Android reports 1.3x as 1.2999999523", () => {
  it("uses the 2x2 arrow grid at 1.2999999523, and the one-row layout below 1.29", () => {
    expect(moveArrowLayout(1.2999999523)).toBe("grid");
    expect(moveArrowLayout(1.3)).toBe("grid");
    expect(moveArrowLayout(1.15)).toBe("row");
    expect(scaleAtLeast(1.4999999, 1.5)).toBe(true);
    expect(scaleAtLeast(1.45, 1.5)).toBe(false);
  });
});

describe("VC53 item 6: the selected step chip", () => {
  it("says '✓ 5 m' at every scale; the others carry no tick", () => {
    expect(stepChipLabel(5, 5)).toBe("✓ 5 m");
    expect(stepChipLabel(1, 5)).toBe("1 m");
  });
});

describe("VC53 item 3: at 1.5x and up the map strip may drop to 35%", () => {
  it("at 2x the panel fits without scrolling when the plant name is one line", () => {
    const strip = moveStripMinHeight({ ...QA, fontScale: 2 });
    const room = QA.screenHeight - QA.topChrome - strip;
    expect(QA.topChrome + strip).toBeGreaterThanOrEqual(Math.ceil(QA.screenHeight * 0.35));
    expect(movePanelHeight(2)).toBeLessThanOrEqual(room);
    // A wrapped plant name (one more title line) still scrolls.
    expect(movePanelHeight(2) + Math.ceil(24 * 1.5)).toBeGreaterThan(room);
  });

  it("with a gesture-bar inset the panel still fits at 2x", () => {
    const strip = moveStripMinHeight({ ...QA, fontScale: 2, safeBottom: 24 });
    expect(movePanelHeight(2, 24)).toBeLessThanOrEqual(QA.screenHeight - QA.topChrome - strip);
  });

  it("below 1.5x the strip keeps its 30% floor", () => {
    expect(moveStripMinHeight({ ...QA, fontScale: 1.3 })).toBeGreaterThanOrEqual(Math.ceil(QA.screenHeight * 0.3));
    expect(moveStripMinHeight({ ...QA, fontScale: 1 })).toBeGreaterThanOrEqual(Math.ceil(QA.screenHeight * 0.3));
  });
});

describe("VC53 item 1: the open spot card at 2x (u01)", () => {
  it("caps the card at half the screen", () => {
    expect(fieldCardMaxHeight(731)).toBe(365);
  });

  it("keeps the three map buttons while 96dp or more of map shows between them and the card", () => {
    expect(FIELD_CARD_MIN_GAP).toBe(96);
    expect(fieldCardChrome({ screenHeight: 731, cardHeight: 365, stackBottom: 230 })).toEqual({ gap: 136, hideControls: false });
  });

  it("hides them below 96dp, until the card closes", () => {
    expect(fieldCardChrome({ screenHeight: 731, cardHeight: 365, stackBottom: 300 }).hideControls).toBe(true);
    expect(fieldCardChrome({ screenHeight: 731, cardHeight: 0, stackBottom: 300 }).hideControls).toBe(false);
  });

  it("puts Show list and Filters side by side at 2x (their labels capped so both fit)", () => {
    expect(toolRowLayout(2, 411, 48).stacked).toBe(true);
    const row = fieldCardToolRow(2, 411, 48);
    expect(row.stacked).toBe(false);
    expect(row.labelScale).toBeLessThanOrEqual(1.3);
    expect(row.labelScale).toBeGreaterThanOrEqual(1);
    expect(row.fits).toBe(true);
    // Emulator 2x: a 314dp row in the 311dp column clipped Filters' right border.
    expect(row.panelWidth).toBeLessThanOrEqual(row.centerWidth);
  });

  it("leaves 1x as it was", () => {
    const row = fieldCardToolRow(1, 411, 48);
    expect(row.labelScale).toBe(1);
    expect(row.panelWidth).toBe(toolRowLayout(1, 411, 48).panelWidth);
  });
});

describe("VC53 item 1: the map screen wires the open card", () => {
  it("uses the side-by-side row, hides the three buttons when the gap is short, and pads the card for the gesture bar", async () => {
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("fieldCardToolRow(fontScale, windowSize.width, zoom.columnWidth)");
    expect(screen).toContain("fieldCardChrome({");
    expect(screen).toContain("{browseHidden || hideFieldControls ? null : (");
    expect(screen).toContain("onCardOpen={setFieldCardOpen}");
    expect(screen).toContain("safeBottom={insets.bottom}");
  });
});

describe("VC53 item 1, emulator 2x recheck", () => {
  it("judges the gap from the side-by-side stack, even before the stack is measured again", async () => {
    const { fieldStackBottom } = await import("@/data/fieldCheck");
    // Measured while Show list and Filters were stacked; the card row drops one 56dp row and its 8dp gap.
    expect(fieldStackBottom({ measured: 327, measuredStacked: true, stacked: false })).toBe(263);
    expect(fieldStackBottom({ measured: 263, measuredStacked: false, stacked: false })).toBe(263);
  });

  it("remounts the tool row when it switches between stacked and side by side, so Android drops the 100% basis", async () => {
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain('key={tools.stacked ? "tools-stacked" : "tools-row"}');
    expect(screen).toContain("fieldStackBottom({ measured: stackBottom, measuredStacked: stackMeasuredStacked, stacked: tools.stacked })");
  });
});

describe("VC53 item 1, emulator 2x recheck 3", () => {
  it("re-centres the open spot when the stack changes under it, after the new padding is sent", async () => {
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const handler = screen.slice(screen.indexOf("function onControlsLayout"), screen.indexOf("function tabBarOverlap"));
    expect(handler).toContain("if (fieldCheck && fieldCardOpen && !fieldMoving && fieldCenter.current && next !== stackBottom)");
    expect(handler).toContain("setCenterRequest((current) => ({ ...fieldCenter.current!, token: (current?.token ?? 0) + 1 }))");
    expect(screen).toContain("fieldCenter.current = { latitude, longitude };");
    // PlantMap sends the chrome before the centre request in the same commit.
    const plantMap = readFileSync("src/components/PlantMap.tsx", "utf8");
    expect(plantMap.indexOf("mapRef.current?.setChrome(chrome);")).toBeLessThan(plantMap.indexOf("mapRef.current?.centerSpot("));
  });
});
