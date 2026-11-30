import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CODE_EXPIRED,
  CODE_WINDOW_MS,
  CODE_REJECTED,
  CODE_UNCLEAR,
  HOLD_HINT,
  HOLD_HINT_VISITS,
  HOLD_REPEAT_MS,
  HOLD_RING,
  LARGE_MOVE_METERS,
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_DP,
  PIN_CONFIRM_ACTION,
  PIN_HIT_DP,
  PIN_MOVE_ACTION,
  PIN_MOVE_HINT,
  CODE_SEND_SLOW,
  CODE_SEND_TIMEOUT_MS,
  codeSendView,
  SAVE_TIMEOUT_MS,
  UNDO_TOAST_MS,
  arrowAccessibilityLabel,
  cappedFontScale,
  fieldChipLabel,
  gpsAccuracyCopy,
  holdHintVisible,
  lastCheckedLine,
  longPressStart,
  moveInstruction,
  movedMeters,
  wholeMeters,
  moveModeAnnouncement,
  needsLargeMoveConfirm,
  nextHoldHintCount,
  nudgeCoordinate,
  pinMoveAccessibility,
  reduceLongPress,
  RESEND_READY,
  resendButtonFace,
  resendCodeLabel,
  resendReadyAnnouncement,
  signedInAs,
  fieldCheckBarHeight,
  fieldChromeTop,
  pinAbovePanel,
  movePinPadding,
  offlineSavePlan,
  metersPerPixel,
  wasHereOffset,
  showWasHereMarker,
  fieldCheckLeave,
  spotWaitingToSave,
  savedMoveToast,
  newRequestId,
  isRequestUuid,
  freshSaveToken,
  moveDraftAfterMapMove,
  checkedSpotToday,
  saveTimedOut,
  stepAccessibilityLabel,
  undoToastVisible,
  bigMoveCopy,
  queuedSaveToast,
  waitingRowCopy,
  verifyErrorCopy,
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

  it("gives each pin Move pin and Mark position confirmed actions", () => {
    const access = pinMoveAccessibility("Ocotillo", 2);
    expect(access.accessibilityHint).toBe(PIN_MOVE_HINT);
    expect(PIN_MOVE_HINT).toBe("Double-tap to open. Actions available: move pin.");
    expect(access.accessibilityActions).toEqual([PIN_MOVE_ACTION, PIN_CONFIRM_ACTION]);
    expect(PIN_MOVE_ACTION).toEqual({ name: "move", label: "Move pin" });
    expect(PIN_CONFIRM_ACTION).toEqual({ name: "confirm", label: "Mark position confirmed" });
    expect(moveModeAnnouncement("Ocotillo", 2)).toBe(
      "Move mode for Ocotillo spot 2. Use the arrow buttons or pan the map. The pin stays in the center.",
    );
  });

  it("starts a long-press only inside the pin, after 500 ms, and cancels on drift or a second finger", () => {
    expect(LONG_PRESS_MS).toBe(500);
    expect(LONG_PRESS_SLOP_DP).toBe(10);
    expect(PIN_HIT_DP).toBe(60);
    const down = {
      type: "down" as const,
      x: 40,
      y: 40,
      insidePin: true,
      fingers: 1,
      fieldCheck: true,
      admin: true,
      reduceMotion: false,
      now: 1_000,
    };
    const holding = reduceLongPress(longPressStart(), down);
    expect(holding.state.phase).toBe("holding");
    expect(holding.view.scale).toBe(1);
    expect(reduceLongPress(longPressStart(), { ...down, insidePin: false }).state.phase).toBe("idle");
    expect(reduceLongPress(longPressStart(), { ...down, fieldCheck: false }).state.phase).toBe("idle");
    expect(reduceLongPress(longPressStart(), { ...down, admin: false }).state.phase).toBe("idle");
    expect(reduceLongPress(longPressStart(), { ...down, fingers: 2 }).state.phase).toBe("idle");

    const early = reduceLongPress(holding.state, { type: "tick", now: 1_000 + 499 });
    expect(early.view.activate).toBe(false);
    expect(early.view.showRing).toBe(true);
    expect(early.view.scale).toBeGreaterThan(1);
    expect(early.view.scale).toBeLessThan(1.15);

    const slipped = reduceLongPress(holding.state, { type: "move", x: 40 + LONG_PRESS_SLOP_DP + 0.1, y: 40, fingers: 1, now: 1_200 });
    expect(slipped.view.cancelledAsPan).toBe(true);
    expect(slipped.view.activate).toBe(false);
    const stayed = reduceLongPress(holding.state, { type: "move", x: 40 + LONG_PRESS_SLOP_DP, y: 40, fingers: 1, now: 1_200 });
    expect(stayed.state.phase).toBe("holding");

    const secondFinger = reduceLongPress(holding.state, { type: "move", x: 40, y: 40, fingers: 2, now: 1_200 });
    expect(secondFinger.view.cancelledAsPan).toBe(true);

    const fired = reduceLongPress(holding.state, { type: "tick", now: 1_000 + LONG_PRESS_MS });
    expect(fired.view.activate).toBe(true);
    expect(fired.view.scale).toBe(1.15);
    expect(fired.view.dragOnRelease).toBe(false);
    expect(HOLD_RING).toBe("#1E5A85");

    const calm = reduceLongPress(longPressStart(), { ...down, reduceMotion: true });
    const calmTick = reduceLongPress(calm.state, { type: "tick", now: 1_250 });
    expect(calmTick.view.scale).toBe(1);
    expect(calmTick.view.showRing).toBe(true);
  });

  it("shows the hold tip for the first three visits only", () => {
    expect(HOLD_HINT).toBe("Tip: press and hold a pin to move it.");
    expect(holdHintVisible(0)).toBe(true);
    expect(holdHintVisible(2)).toBe(true);
    expect(holdHintVisible(HOLD_HINT_VISITS)).toBe(false);
    expect(nextHoldHintCount(0)).toBe(1);
    expect(nextHoldHintCount(2)).toBe(3);
  });

  it("counts down 30 seconds before another code, and uses the sign-in error sentences", () => {
    const sentAt = 10_000;
    expect(resendCodeLabel(sentAt, sentAt + 6_000)).toEqual({ enabled: false, label: "Send a new code in 0:24" });
    expect(resendCodeLabel(sentAt, sentAt + 30_000)).toEqual({ enabled: true, label: "Send a new code" });
    expect(verifyErrorCopy("Token has expired or is invalid", 6 * 60 * 1000)).toBe(CODE_UNCLEAR);
    expect(verifyErrorCopy("otp_expired", 6 * 60 * 1000)).toBe(CODE_UNCLEAR);
    expect(verifyErrorCopy("otp_expired")).toBe(CODE_UNCLEAR);
    expect(verifyErrorCopy("otp_expired", CODE_WINDOW_MS)).toBe(CODE_EXPIRED);
    expect(verifyErrorCopy("Token has expired or is invalid", sentAt + CODE_WINDOW_MS)).toBe(CODE_EXPIRED);
    expect(verifyErrorCopy("Invalid login")).toBe(CODE_UNCLEAR);
    expect(CODE_UNCLEAR).toBe("That code didn't work or has expired. Check the email or send a new code.");
    expect(bigMoveCopy("Red Yucca", 1, 60)).toBe("This moves Red Yucca · Spot 1 about 60 m. That's farther than usual. Save anyway?");
    expect(queuedSaveToast(1)).toBe("Spot 1 will save when you're online.");
    expect(waitingRowCopy(false)).toBe("Waiting to save (offline)");
    expect(waitingRowCopy(true)).toBe("Waiting to save. Trying again…");
    expect(CODE_REJECTED).toBe("That code didn't work. Check the email and try again.");
    expect(CODE_EXPIRED).toBe("Code expired. Send a new one.");
    expect(lastCheckedLine("2026-11-12T19:00:00.000Z", "Eric")).toBe("Last checked Nov 12 by Eric");
  });

  it("centers a move pin above the panel and confirms a 697 m jump", () => {
    expect(needsLargeMoveConfirm(697)).toBe(true);
    const y = pinAbovePanel({ height: 800, top: 88, panel: 280 });
    expect(y).toBeLessThan(800 - 280);
    expect(y).toBeGreaterThan(88);
    expect(movePinPadding(280)).toBe(280);
    expect(offlineSavePlan(false)).toBe("queue");
    expect(offlineSavePlan(true)).toBe("send");
    const here = wasHereOffset(
      { latitude: 31.9, longitude: -110.94 },
      { latitude: 31.89, longitude: -110.94 },
    );
    expect(here.y).toBeLessThan(0);
    expect(Math.abs(here.x)).toBeLessThan(1);
    expect(Math.round(5 / metersPerPixel(31.89))).toBeGreaterThan(8);
  });

  it("keeps a move draft when the map jumps without a gesture", () => {
    const pin = { latitude: 31.89, longitude: -110.94 };
    const highway = { latitude: 31.8963, longitude: -110.94 };
    const jumped = moveDraftAfterMapMove({ draft: pin, reported: highway, gesture: false, followMap: true });
    expect(jumped.draft).toEqual(pin);
    expect(jumped.recenter).toBe(true);
    expect(wholeMeters(movedMeters(pin, jumped.draft))).toBe(0);
    const pan = { latitude: 31.89015, longitude: -110.94 };
    const dragged = moveDraftAfterMapMove({ draft: pin, reported: pan, gesture: true, followMap: true });
    expect(dragged.draft).toEqual(pan);
    expect(dragged.recenter).toBe(false);
    const saving = moveDraftAfterMapMove({ draft: pin, reported: pan, gesture: true, followMap: false });
    expect(saving.draft).toEqual(pin);
  });

  it("issues an RFC 4122 id when randomUUID is missing, including confirm", () => {
    const previous = globalThis.crypto;
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: {
        getRandomValues(target: Uint8Array) {
          for (let index = 0; index < target.length; index += 1) target[index] = (index * 13 + 7) & 255;
          return target;
        },
      },
    });
    try {
      expect(globalThis.crypto.randomUUID).toBeUndefined();
      const id = newRequestId();
      expect(isRequestUuid(id)).toBe(true);
      expect(id.startsWith("req-")).toBe(false);
      const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
      const confirm = mode.slice(mode.indexOf("async function confirmSpot"), mode.indexOf("async function undoLast"));
      expect(confirm).toContain("requestId: newRequestId()");
      const undo = mode.slice(mode.indexOf("async function undoLast"), mode.indexOf("const holdTimers"));
      expect(undo).toContain("newRequestId()");
      expect(undo).toContain("undoOf:");
      expect(mode).not.toContain("`req-");
    } finally {
      Object.defineProperty(globalThis, "crypto", { configurable: true, value: previous });
    }
  });

  it("toasts a flushed move and hides a waiting line once the queue is empty", () => {
    expect(savedMoveToast({ kind: "move", requestId: "abc", spot: 4 })).toEqual({ spot: 4, requestId: "abc" });
    expect(savedMoveToast({ kind: "confirm", requestId: "abc", spot: 4 })).toBeNull();
    expect(spotWaitingToSave([], "spot")).toBe(false);
    expect(spotWaitingToSave([{ spotId: "spot", status: "failed" }], "spot")).toBe(false);
    expect(spotWaitingToSave([{ spotId: "spot", status: "pending" }], "spot")).toBe(true);
    expect(showWasHereMarker(2.5)).toBe(false);
    expect(showWasHereMarker(3)).toBe(true);
    expect(fieldCheckLeave({ moving: true, movedMeters: 12, queued: 0 })).toBe("move");
    expect(fieldCheckLeave({ moving: false, movedMeters: 0, queued: 1 })).toBe("queue");
    expect(fieldCheckLeave({ moving: true, movedMeters: 0, queued: 0 })).toBeNull();
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    const flush = mode.slice(mode.indexOf("async function flushQueue"), mode.indexOf("const flushRef"));
    expect(flush).toContain("setToast");
    expect(flush).toContain("savedMoveToast");
    expect(mode).toContain("BackHandler");
    expect(mode).toContain("spotWaitingToSave");
    expect(mode).toContain("fieldCheckLeave");
    const toastAt = mode.indexOf("styles.toast");
    const toastStyle = mode.slice(toastAt, mode.indexOf("modal:", toastAt));
    expect(toastStyle).toContain('flexDirection: "column"');
    expect(mode).toContain("maxFontSizeMultiplier={1.5}>Undo for 10 sec");
    expect(mode).toContain("styles.toastUndo");
    const undoStyle = mode.slice(mode.indexOf("toastUndo:"), mode.indexOf("gpsLine:"));
    expect(undoStyle).toContain("minHeight: 56");
    expect(undoStyle).toContain("minWidth: 48");
    const undoAt = mode.indexOf("async function undoLast");
    const undoBody = mode.slice(undoAt, mode.indexOf("const holdTimers"));
    expect(undoBody).toContain("clearCheck(");
    expect(mode).toContain("paddingHorizontal: 4");
    expect(mode).toContain("styles.gpsLine");
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain("selected && whereOffline.showPlantCard && !fieldCheck");
    expect(map).toContain("fieldCover");
    expect(map).toContain("fieldCheck ? theme.colors.sky : theme.colors.sand");
  });

  it("queues an offline save and sends it when the connection returns", () => {
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    const offline = mode.slice(mode.indexOf("if (!online)"), mode.indexOf("const deadline = saveDeadline(started)"));
    expect(offline).toContain("setMoving(false)");
    expect(offline).toContain("queued: true");
    expect(offline).not.toContain("could_not_save");
    expect(mode).toContain("Waiting to save");
    expect(mode).toContain("wasOffline");
    expect(mode).toContain("#EADBC2");
    expect(mode).toContain("#544A42");
    expect(mode).toContain("Was here");
    expect(mode).toContain("scaleBar(");
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain('barStyle={fieldCheck ? "light-content" : "dark-content"}');
    expect(map).toContain("fieldCheck ? theme.colors.sky : theme.colors.sand");
    expect(map).toContain("centerPadded={fieldMoving || movePanel > 0}");
    expect(map).toContain("fieldMoving ? null");
    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(screen).toContain("codeRef.current?.focus()");
    expect(screen).toContain("autoFocus");
  });

  it("retries a save with a refreshed token instead of the failed one", () => {
    expect(freshSaveToken("new-token", "old-token")).toBe("new-token");
    expect(freshSaveToken(null, "old-token")).toBe("old-token");
    expect(freshSaveToken("", "old-token")).toBe("old-token");
    expect(freshSaveToken(null, null)).toBeNull();
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    const saveAt = mode.indexOf("async function save(");
    const sendAt = mode.indexOf("await send(", saveAt);
    expect(mode.slice(saveAt, sendAt)).toContain("refreshToken(deadline)");
    const refreshAt = mode.indexOf("function refreshToken(");
    expect(mode.slice(refreshAt, refreshAt + 300)).toContain("props.refreshAccessToken()");
    expect(mode.slice(saveAt, sendAt)).toContain("freshSaveToken");
  });

  it("counts a spot today only after a successful check", () => {
    const now = new Date("2026-11-12T19:00:00.000Z");
    expect(checkedSpotToday({ checkedAt: null, now, saved: false })).toBe(false);
    expect(checkedSpotToday({ checkedAt: "2026-11-12T18:00:00.000Z", now, saved: false })).toBe(false);
    expect(checkedSpotToday({ checkedAt: "2026-11-12T18:00:00.000Z", now, saved: true })).toBe(true);
    expect(checkedSpotToday({ checkedAt: "2026-11-11T18:00:00.000Z", now, saved: true })).toBe(false);
  });

  it("opens the code step after 15 seconds without calling the send a failure", () => {
    expect(CODE_SEND_TIMEOUT_MS).toBe(15_000);
    expect(CODE_SEND_SLOW).toBe("This is taking longer than usual. If the email arrived, enter the code. If not, send a new one.");
    expect(codeSendView({ elapsedMs: 2_000, settled: undefined })).toEqual({
      busy: true,
      notice: null,
      error: null,
      codeStep: false,
    });
    expect(codeSendView({ elapsedMs: 15_000, settled: undefined })).toEqual({
      busy: false,
      notice: "slow",
      error: null,
      codeStep: true,
    });
    expect(codeSendView({ elapsedMs: 2_000, settled: null })).toEqual({
      busy: false,
      notice: "sent",
      error: null,
      codeStep: true,
    });
    expect(codeSendView({ elapsedMs: 40_000, settled: null })).toEqual({
      busy: false,
      notice: "sent",
      error: null,
      codeStep: true,
    });
    expect(codeSendView({ elapsedMs: 20_000, settled: "Too many requests" })).toEqual({
      busy: false,
      notice: null,
      error: "Too many requests",
      codeStep: true,
    });
    expect(codeSendView({ elapsedMs: 3_000, settled: "Network request failed" })).toEqual({
      busy: false,
      notice: null,
      error: "Network request failed",
      codeStep: false,
    });
    const screen = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(screen).toContain("CODE_SEND_SLOW");
    expect(screen).toContain("codeSendView(");
    expect(screen).not.toContain("Couldn't send the code");
  });

  it("keeps the field-check bar readable and the zoom below it", () => {
    expect(cappedFontScale(2, 1.5)).toBe(1.5);
    expect(fieldCheckBarHeight(1)).toBeGreaterThanOrEqual(56);
    expect(fieldCheckBarHeight(2)).toBeGreaterThan(fieldCheckBarHeight(1));
    const mode = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(mode).toContain("maxFontSizeMultiplier={1.5}");
    expect(mode).toContain('flexShrink: 0');
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain("fieldChromeTop(");
    expect(map).toContain("team.isAdmin && !fieldCheck");
    expect(map).not.toContain("mapAvailable && !fieldCheck");
    expect(map).toContain("📋 Field check");
    const about = readFileSync("src/app/about.tsx", "utf8");
    const signedAt = about.indexOf("team.signedIn");
    const signed = about.slice(signedAt, about.indexOf("router.push", signedAt));
    expect(signed).toContain("styles.signedIn");
    expect(about).toMatch(/signedIn:\s*\{[^}]*flexDirection:\s*"column"/);
    expect(about).toMatch(/signOut:\s*\{[^}]*minHeight:\s*48/);
    expect(about).toContain("signedInAs(team.displayName)");
    expect(about).not.toContain("Alert.alert");
    expect(about).toContain("Sign out of team tools?");
    expect(signedInAs("Eric")).toBe("Signed in as Eric");
    expect(signedInAs(null)).toBe("Signed in as team member");
    expect(signedInAs("Team member")).toBe("Signed in as team member");
    expect(resendButtonFace(false)).toMatchObject({ backgroundColor: "#EADBC2", borderWidth: 1.5, color: "rgba(31,26,23,0.7)" });
    expect(resendButtonFace(true).borderColor).toBe("#2F5D3A");
    expect(resendReadyAnnouncement(false, false)).toBeNull();
    expect(resendReadyAnnouncement(true, true)).toBeNull();
    expect(resendReadyAnnouncement(false, true)).toBe(RESEND_READY);
    expect(RESEND_READY).toBe("You can send a new code now");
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
    expect(fieldChipLabel("Red Yucca", 1)).toBe("Red Yucca 1");
    expect(fieldChipLabel("Ocotillo", 2)).toBe("Ocotillo 2");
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
