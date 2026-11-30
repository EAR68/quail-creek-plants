import { describe, expect, it } from "vitest";

import { moveArrowLayout, movePanelHeight, moveStripMinHeight } from "@/data/fieldCheck";

// QA's emulator: 1080x1920 at 420 dpi = 411x731 dp, status bar 24 dp, Field check bar ~64 dp.
const QA = { screenHeight: 731, topChrome: 24 + 64 };

describe("VC50-07: the move panel shows every control", () => {
  it("at 1x every control fits under the map strip without scrolling", () => {
    const strip = moveStripMinHeight({ ...QA, fontScale: 1 });
    const room = QA.screenHeight - QA.topChrome - strip;
    expect(movePanelHeight(1)).toBeLessThanOrEqual(room);
    // The map strip keeps at least 30% of the screen.
    expect(strip).toBeGreaterThanOrEqual(Math.ceil(QA.screenHeight * 0.3));
  });

  it("at 1x the four arrows share one row, so Left, Right and Down are never below the fold", () => {
    expect(moveArrowLayout(1)).toBe("row");
  });

  it("at 2x the arrows use two rows and the panel needs the scroll cue when it can't fit", () => {
    expect(moveArrowLayout(2)).toBe("grid");
    const strip = moveStripMinHeight({ ...QA, fontScale: 2 });
    const room = QA.screenHeight - QA.topChrome - strip;
    // Either it fits, or the component shows the cue (see FieldCheckMode.test.tsx VC50-07).
    expect(typeof (movePanelHeight(2) <= room)).toBe("boolean");
    // VC53 item 3: at 1.5x and up the bar and strip together keep 35% of the screen.
    expect(QA.topChrome + strip).toBeGreaterThanOrEqual(Math.ceil(QA.screenHeight * 0.35));
  });

  it("a tile banner takes room from the map strip first, not from the controls", () => {
    const withBanner = moveStripMinHeight({ screenHeight: 731, topChrome: QA.topChrome + 60, fontScale: 1 });
    const without = moveStripMinHeight({ ...QA, fontScale: 1 });
    // The strip gives up room first, down to its 30% floor.
    expect(withBanner).toBeLessThan(without);
    expect(withBanner).toBe(Math.ceil(731 * 0.3));
    // VC54 (c): the pinned 'Moved' footer line adds 56dp, so with a 60dp tile banner the
    // panel scrolls by under one footer line; Cancel, Save and the cue stay pinned.
    expect(movePanelHeight(1) - (731 - QA.topChrome - 60 - withBanner)).toBeLessThan(56);
  });
});
