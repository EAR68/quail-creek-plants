import { describe, expect, it } from "vitest";

import { fieldCheckBarHeight, moveArrowClearance, moveStatusLabel } from "@/data/fieldCheck";

// QA's emulator: 1080x1920 at 420dpi = 411x731dp; a taller phone too.
describe("vc56 item 1: the first arrow row is fully above the fade without scrolling", () => {
  for (const screenHeight of [731, 800]) {
    for (const fontScale of [1.2999999523, 1.5, 2]) {
      for (const offline of [false, true]) {
        for (const safeBottom of [0, 24]) {
          it(`${screenHeight}dp, ${fontScale.toFixed(1)}x, ${offline ? "offline" : "online"}, inset ${safeBottom}: 48dp+ row and label at least 8dp above the fade`, () => {
            const clearance = moveArrowClearance({ screenHeight, topChrome: fieldCheckBarHeight(fontScale), fontScale, safeBottom, offline });
            expect(clearance.rowHeight).toBeGreaterThanOrEqual(48);
            expect(clearance.aboveFade).toBeGreaterThanOrEqual(8);
          });
        }
      }
    }
  }
});

describe("vc56 item 1: the footer status line", () => {
  it("says 'Moved 0 m · Offline' offline, breakable only after the dot", () => {
    expect(moveStatusLabel(0, true)).toBe("Moved\u00a00\u00a0m\u00a0· Offline");
    expect(moveStatusLabel(5, false)).toBe("Moved\u00a05\u00a0m");
    // Only one ordinary space: the one after the dot.
    expect(moveStatusLabel(12, true).split(" ")).toHaveLength(2);
  });
});
