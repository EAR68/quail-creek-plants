import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  HOLD_REPEAT_MS,
  LARGE_MOVE_METERS,
  PIN_MOVE_ACTION,
  PIN_MOVE_HINT,
  SAVE_TIMEOUT_MS,
  UNDO_TOAST_MS,
  arrowAccessibilityLabel,
  cappedFontScale,
  gpsAccuracyCopy,
  moveInstruction,
  needsLargeMoveConfirm,
  nudgeCoordinate,
  pinMoveAccessibility,
  saveTimedOut,
  stepAccessibilityLabel,
  undoToastVisible,
} from "@/data/fieldCheck";
import { distanceMeters } from "@/data/distance";

describe("field check move rules", () => {
  it("asks before a move over 50 meters and not before a shorter one", () => {
    expect(LARGE_MOVE_METERS).toBe(50);
    expect(needsLargeMoveConfirm(50)).toBe(false);
    expect(needsLargeMoveConfirm(50.1)).toBe(true);
    expect(needsLargeMoveConfirm(120)).toBe(true);
  });

  it("nudges north by about the step size", () => {
    const start = { latitude: 31.89, longitude: -110.94 };
    const next = nudgeCoordinate(start, "north", 5);
    const meters = distanceMeters(start, next);
    expect(meters).toBeGreaterThan(4.5);
    expect(meters).toBeLessThan(5.5);
    expect(next.latitude).toBeGreaterThan(start.latitude);
    expect(next.longitude).toBeCloseTo(start.longitude, 6);
  });

  it("speaks compass directions for the north-up arrow pad", () => {
    expect(arrowAccessibilityLabel("north", 5)).toBe("Move pin north 5 meters");
    expect(arrowAccessibilityLabel("east", 5)).toBe("Move pin east 5 meters");
    expect(arrowAccessibilityLabel("south", 1)).toBe("Move pin south 1 meters");
    expect(arrowAccessibilityLabel("west", 20)).toBe("Move pin west 20 meters");
    expect(stepAccessibilityLabel(5, true)).toBe("Step size 5 meters, selected");
    expect(stepAccessibilityLabel(1, false)).toBe("Step size 1 meters");
  });

  it("gives the long-press shortcut a hint and an action, besides the Move pin button", () => {
    const access = pinMoveAccessibility("Ocotillo", 2);
    expect(access.accessibilityHint).toBe(PIN_MOVE_HINT);
    expect(access.accessibilityActions).toEqual([PIN_MOVE_ACTION]);
    expect(PIN_MOVE_ACTION).toEqual({ name: "longpress", label: "Move pin" });
    expect(access.accessibilityLabel).toBe("Ocotillo, spot 2");
    expect(PIN_MOVE_HINT.toLowerCase()).toContain("move pin");
  });

  it("turns a save into an error after 15 seconds", () => {
    expect(SAVE_TIMEOUT_MS).toBe(15_000);
    const started = 1_000;
    expect(saveTimedOut(started, started + 14_999)).toBe(false);
    expect(saveTimedOut(started, started + 15_000)).toBe(true);
  });

  it("keeps the undo toast for 10 seconds, and longer while a screen reader is on", () => {
    expect(UNDO_TOAST_MS).toBe(10_000);
    expect(HOLD_REPEAT_MS).toBe(400);
    const shownAt = 5_000;
    expect(undoToastVisible({ shownAt, now: shownAt + 9_000, screenReader: false, dismissed: false })).toBe(true);
    expect(undoToastVisible({ shownAt, now: shownAt + 10_000, screenReader: false, dismissed: false })).toBe(false);
    expect(undoToastVisible({ shownAt, now: shownAt + 60_000, screenReader: true, dismissed: false })).toBe(true);
    expect(undoToastVisible({ shownAt, now: shownAt + 1_000, screenReader: true, dismissed: true })).toBe(false);
  });

  it("caps the field-check bar at 1.5 and shortens the move instruction", () => {
    expect(cappedFontScale(2, 1.5)).toBe(1.5);
    expect(cappedFontScale(1.2, 1.5)).toBe(1.2);
    expect(moveInstruction(1)).toContain("Drag the map");
    expect(moveInstruction(1.5)).toBe("Pin stays in the center.");
  });

  it("names GPS accuracy and warns when it is weak or unknown", () => {
    expect(gpsAccuracyCopy(6)).toEqual({ line: "GPS accuracy ±6 m", weak: false });
    expect(gpsAccuracyCopy(15)).toEqual({ line: "GPS accuracy ±15 m", weak: false });
    expect(gpsAccuracyCopy(16).weak).toBe(true);
    expect(gpsAccuracyCopy(16).line).toBe("GPS accuracy ±16 m");
    expect(gpsAccuracyCopy(null)).toEqual({
      line: "GPS accuracy unknown",
      weak: true,
    });
  });
});

describe("admin identity stays off the public bundle", () => {
  it("does not put Eric's sign-in email in src", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|json)$/.test(entry.name) && !entry.name.includes(".test.")) {
          const text = readFileSync(full, "utf8");
          if (text.includes("ericrosenberg@gmail.com")) hits.push(path.relative(process.cwd(), full));
        }
      }
    };
    walk(path.join(process.cwd(), "src"));
    expect(hits).toEqual([]);
  });
});
