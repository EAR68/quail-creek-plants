import { describe, expect, it } from "vitest";

import {
  TRY_AGAIN_HOLD_MS,
  initialTryAgain,
  pressTryAgain,
  settleTryAgain,
  tryAgainControl,
  tryAgainDisabled,
  tryAgainLabel,
} from "@/components/mapRetry";

describe("try again feedback", () => {
  it("shows Trying… and stays disabled for at least a second", () => {
    const pressed = pressTryAgain(1_000);
    expect(TRY_AGAIN_HOLD_MS).toBeGreaterThanOrEqual(1000);
    expect(tryAgainLabel(pressed)).toBe("Trying…");
    expect(tryAgainDisabled(pressed)).toBe(true);
    const control = tryAgainControl(pressed);
    expect(control.disabled).toBe(false);
    expect(control.busy).toBe(true);
    expect(control.accessibilityState).toEqual({ busy: true, disabled: false });
    const early = settleTryAgain(pressed, 1_000 + TRY_AGAIN_HOLD_MS - 1, "failed");
    expect(tryAgainLabel(early)).toBe("Trying…");
    expect(tryAgainDisabled(early)).toBe(true);
    expect(early.announcement).toBe("");
  });

  it("restores Try again and announces when that attempt still fails", () => {
    const pressed = pressTryAgain(5_000);
    const settled = settleTryAgain(pressed, 5_000 + TRY_AGAIN_HOLD_MS, "failed");
    expect(tryAgainLabel(settled)).toBe("Try again");
    expect(tryAgainDisabled(settled)).toBe(false);
    expect(settled.announcement).toBe("Still no connection");
  });

  it("drops the busy label when the map loads, and ignores background failures", () => {
    const pressed = pressTryAgain(0);
    const loaded = settleTryAgain(pressed, 50, "loaded");
    expect(tryAgainLabel(loaded)).toBe("Try again");
    expect(loaded.announcement).toBe("");
    const background = settleTryAgain(initialTryAgain(), 10_000, "failed");
    expect(background.announcement).toBe("");
    expect(tryAgainLabel(background)).toBe("Try again");
    expect(tryAgainDisabled(background)).toBe(false);
  });
});
