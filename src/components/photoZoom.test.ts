import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { viewerCanPage } from "@/components/photoViewer";
import {
  PHOTO_DOUBLE_TAP_MAX_DELAY,
  PHOTO_DOUBLE_TAP_MAX_DISTANCE,
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_MIN,
  PHOTO_ZOOM_SPRING,
  applyFocalZoom,
  clampPhotoPan,
  clampPhotoScale,
  doubleTapGestureLine,
  doubleTapPhotoZoom,
  nextDoubleTapTarget,
  pinchGestureLine,
  panPhoto,
  photoPagingLocked,
  photoPanLimit,
  PHOTO_FITTED_STYLE,
  PHOTO_GESTURE_DEBUG,
  PHOTO_PAN_ACTIVE_OFFSET,
  commitPinchPointers,
  panDeltaAfterLift,
  photoFitControlsEnabled,
  photoGestureDebugEnabled,
  photoGestureDebugHistory,
  photoGestureDebugLine,
  leftoverPanDecision,
  panAfterPinchLift,
  photoPointerHandoff,
  PINCH_FIRST_SAMPLE_MIN,
  finitePinchFocal,
  pinchGestureBegin,
  pinchGestureStart,
  pinchGestureTouchesDown,
  pinchGestureUpdate,
  repeatPinchZoom,
  pinchPointerDecision,
  pinchScaleRatio,
  shouldRebasePinch,
  singlePointerDoubleTap,
  singlePointerPinchClaim,
  photoStepMotion,
  releasePhotoZoom,
  viewerGestureWiring,
  resetPhotoZoom,
  settlePhotoZoom,
  stepPhotoWhileZoomed,
  swipeMayChangePhoto,
  zoomByStep,
  zoomLevelAnnouncement,
} from "@/components/photoZoom";

const frame = { width: 200, height: 100 };

describe("photo zoom math", () => {
  it("keeps the scale between 1x and 4x", () => {
    expect(PHOTO_ZOOM_MIN).toBe(1);
    expect(PHOTO_ZOOM_MAX).toBe(4);
    expect(clampPhotoScale(0)).toBe(1);
    expect(clampPhotoScale(1)).toBe(1);
    expect(clampPhotoScale(2.5)).toBe(2.5);
    expect(clampPhotoScale(4)).toBe(4);
    expect(clampPhotoScale(9)).toBe(4);
    expect(clampPhotoScale(Number.NaN)).toBe(1);
  });

  it("zooms about the pinch center and clamps the pan to the photo edges", () => {
    const centered = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2,
      startFocalX: 0,
      startFocalY: 0,
      focalX: 0,
      focalY: 0,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(centered).toEqual({ scale: 2, translateX: 0, translateY: 0 });

    const rightEdge = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2,
      startFocalX: 100,
      startFocalY: 0,
      focalX: 100,
      focalY: 0,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(rightEdge.scale).toBe(2);
    expect(rightEdge.translateX).toBeCloseTo(-100);
    expect(rightEdge.translateY).toBeCloseTo(0);
    expect(Math.abs(rightEdge.translateX)).toBeLessThanOrEqual(photoPanLimit(frame.width, 2));

    const zoomOut = applyFocalZoom({
      startScale: 4,
      startTranslateX: -300,
      startTranslateY: 0,
      nextScale: 2,
      startFocalX: 0,
      startFocalY: 0,
      focalX: 0,
      focalY: 0,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(zoomOut.scale).toBe(2);
    expect(zoomOut.translateX).toBeCloseTo(-100);
    expect(Math.abs(zoomOut.translateX)).toBeLessThanOrEqual(photoPanLimit(frame.width, 2) + 0.001);

    const dragged = applyFocalZoom({
      startScale: 2,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2,
      startFocalX: 0,
      startFocalY: 0,
      focalX: 30,
      focalY: -12,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(dragged.translateX).toBeCloseTo(30);
    expect(dragged.translateY).toBeCloseTo(-12);
  });

  it("clamps a one-finger pan so the frame never shows blank space", () => {
    expect(photoPanLimit(frame.width, 1)).toBe(0);
    expect(photoPanLimit(frame.width, 2)).toBe(100);
    expect(photoPanLimit(0, 3)).toBe(0);
    const pushed = panPhoto({
      startTranslateX: 90,
      startTranslateY: 40,
      translationX: 50,
      translationY: -100,
      scale: 2,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(pushed).toEqual({ scale: 2, translateX: 100, translateY: -50 });
    const fitted = clampPhotoPan(40, -20, 1, frame.width, frame.height);
    expect(fitted).toEqual({ translateX: 0, translateY: 0 });
  });

  it("cycles double-tap through 1x, 2x, 4x, and 2x, capped at max scale", () => {
    expect(PHOTO_ZOOM_MAX).toBe(4);
    let scale = 1;
    let direction: "up" | "down" = "up";
    const cycle = [
      { step: 1, scale: 2, direction: "up" as const },
      { step: 2, scale: 4, direction: "down" as const },
      { step: 3, scale: 2, direction: "down" as const },
      { step: 4, scale: 1, direction: "up" as const },
    ];
    for (let turn = 0; turn < 2; turn += 1) {
      for (const landed of cycle) {
        const next = nextDoubleTapTarget(scale, direction);
        expect(next).toEqual(landed);
        expect(doubleTapGestureLine(next.step, next.scale)).toBe(
          `QC.Gesture doubletap step=${landed.step} scale=${landed.scale}`,
        );
        scale = next.scale;
        direction = next.direction;
      }
    }

    expect(nextDoubleTapTarget(2, "up", 3)).toEqual({ step: 2, scale: 3, direction: "down" });
    expect(nextDoubleTapTarget(1, "up", 3)).toEqual({ step: 1, scale: 2, direction: "up" });
    expect(nextDoubleTapTarget(3, "down", 3)).toEqual({ step: 3, scale: 2, direction: "down" });
  });

  it("zooms a double tap toward the tapped point", () => {
    const zoomed = doubleTapPhotoZoom({
      scale: 1,
      translateX: 0,
      translateY: 0,
      tapX: 40,
      tapY: -10,
      frameWidth: frame.width,
      frameHeight: frame.height,
      direction: "up",
    });
    expect(zoomed.step).toBe(1);
    expect(zoomed.scale).toBe(2);
    expect(zoomed.translateX).toBeCloseTo(-40);
    expect(zoomed.translateY).toBeCloseTo(10);
    expect(Math.abs(zoomed.translateX)).toBeLessThanOrEqual(photoPanLimit(frame.width, 2) + 0.001);
    expect(Math.abs(zoomed.translateY)).toBeLessThanOrEqual(photoPanLimit(frame.height, 2) + 0.001);

    const tighter = doubleTapPhotoZoom({
      scale: zoomed.scale,
      translateX: zoomed.translateX,
      translateY: zoomed.translateY,
      tapX: 20,
      tapY: 10,
      frameWidth: frame.width,
      frameHeight: frame.height,
      direction: zoomed.direction,
    });
    const photoX = (20 - zoomed.translateX) / zoomed.scale;
    const photoY = (10 - zoomed.translateY) / zoomed.scale;
    expect(tighter.scale).toBe(4);
    expect(tighter.step).toBe(2);
    expect(photoX * tighter.scale + tighter.translateX).toBeCloseTo(20);
    expect(photoY * tighter.scale + tighter.translateY).toBeCloseTo(10);
    expect(Math.abs(tighter.translateX)).toBeLessThanOrEqual(photoPanLimit(frame.width, 4) + 0.001);
    expect(Math.abs(tighter.translateY)).toBeLessThanOrEqual(photoPanLimit(frame.height, 4) + 0.001);
  });

  it("snaps a pinch to the nearest step in the current direction without skipping", () => {
    expect(nextDoubleTapTarget(1.6, "up")).toEqual({ step: 1, scale: 2, direction: "up" });
    expect(nextDoubleTapTarget(2.2, "up")).toEqual({ step: 2, scale: 4, direction: "down" });
    expect(nextDoubleTapTarget(3.2, "up")).toEqual({ step: 2, scale: 4, direction: "down" });
    expect(nextDoubleTapTarget(4, "up")).toEqual({ step: 3, scale: 2, direction: "down" });

    expect(nextDoubleTapTarget(3.2, "down")).toEqual({ step: 3, scale: 2, direction: "down" });
    expect(nextDoubleTapTarget(2.05, "down")).toEqual({ step: 3, scale: 2, direction: "down" });
    expect(nextDoubleTapTarget(2, "down")).toEqual({ step: 4, scale: 1, direction: "up" });
    expect(nextDoubleTapTarget(1.4, "down")).toEqual({ step: 4, scale: 1, direction: "up" });
    expect(nextDoubleTapTarget(1, "down")).toEqual({ step: 1, scale: 2, direction: "up" });

    const up = doubleTapPhotoZoom({
      scale: 1.6,
      translateX: -12,
      translateY: 4,
      tapX: 16,
      tapY: -6,
      frameWidth: frame.width,
      frameHeight: frame.height,
      direction: "up",
    });
    expect(up.scale).toBe(2);
    expect(up.step).toBe(1);
    const upPointX = (16 - -12) / 1.6;
    const upPointY = (-6 - 4) / 1.6;
    expect(upPointX * up.scale + up.translateX).toBeCloseTo(16);
    expect(upPointY * up.scale + up.translateY).toBeCloseTo(-6);

    const down = doubleTapPhotoZoom({
      scale: 3.2,
      translateX: 20,
      translateY: -8,
      tapX: -10,
      tapY: 12,
      frameWidth: frame.width,
      frameHeight: frame.height,
      direction: "down",
    });
    expect(down.scale).toBe(2);
    expect(down.step).toBe(3);
    const downPointX = (-10 - 20) / 3.2;
    const downPointY = (12 - -8) / 3.2;
    expect(downPointX * down.scale + down.translateX).toBeCloseTo(-10);
    expect(downPointY * down.scale + down.translateY).toBeCloseTo(12);
  });

  it("locks paging while zoomed and resets zoom when the photo changes", () => {
    expect(viewerCanPage(1)).toBe(true);
    expect(viewerCanPage(1.05)).toBe(true);
    expect(photoPagingLocked(1)).toBe(false);
    expect(photoPagingLocked(1.05)).toBe(false);
    expect(photoPagingLocked(1.2)).toBe(true);
    expect(photoPagingLocked(2.5)).toBe(true);
    expect(photoPagingLocked(4)).toBe(true);

    const zoomed = zoomByStep({ scale: 1, translateX: 0, translateY: 0 }, 1.5, frame);
    expect(zoomed.scale).toBe(2.5);
    expect(photoPagingLocked(zoomed.scale)).toBe(true);
    expect(resetPhotoZoom()).toEqual({ scale: 1, translateX: 0, translateY: 0 });
    expect(photoPagingLocked(resetPhotoZoom().scale)).toBe(false);
  });

  it("steps the buttons within the limits and keeps a forgiving double-tap", () => {
    expect(zoomByStep({ scale: 1, translateX: 0, translateY: 0 }, 0.5, frame).scale).toBe(1.5);
    expect(zoomByStep({ scale: 1, translateX: 0, translateY: 0 }, -0.5, frame).scale).toBe(1);
    expect(zoomByStep({ scale: 3.7, translateX: 0, translateY: 0 }, 0.5, frame).scale).toBe(4);
    expect(PHOTO_ZOOM_SPRING.overshootClamping).toBe(true);
    expect(PHOTO_DOUBLE_TAP_MAX_DELAY).toBeGreaterThanOrEqual(400);
    expect(PHOTO_DOUBLE_TAP_MAX_DISTANCE).toBeGreaterThanOrEqual(40);
  });

  it("keeps the live pinch when the fingers lift and clamps only past the edges", () => {
    const live = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2.4,
      startFocalX: 30,
      startFocalY: -8,
      focalX: 36,
      focalY: -14,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(releasePhotoZoom(live, frame)).toEqual(live);
    expect(settlePhotoZoom(live, frame, false)).toEqual({ zoom: live, animated: false });
    expect(settlePhotoZoom(live, frame, true)).toEqual({ zoom: live, animated: false });

    const over = { scale: 3.2, translateX: 999, translateY: -999 };
    const clamped = releasePhotoZoom(over, frame);
    expect(clamped.scale).toBeCloseTo(3.2);
    expect(clamped.translateX).toBeCloseTo(photoPanLimit(frame.width, 3.2));
    expect(clamped.translateY).toBeCloseTo(-photoPanLimit(frame.height, 3.2));
    expect(clamped).not.toEqual(over);
    expect(settlePhotoZoom(over, frame, false).animated).toBe(true);
    expect(settlePhotoZoom(over, frame, false).zoom).toEqual(clamped);
    expect(settlePhotoZoom(over, frame, true)).toEqual({ zoom: clamped, animated: false });

    for (const scale of [1.01, 1.04, 1.05]) {
      const nearlyFitted = { scale, translateX: 12, translateY: -4 };
      expect(releasePhotoZoom(nearlyFitted, frame)).toEqual(resetPhotoZoom());
      expect(photoFitControlsEnabled(scale)).toBe(false);
      expect(settlePhotoZoom(nearlyFitted, frame, false)).toEqual({ zoom: resetPhotoZoom(), animated: true });
      expect(settlePhotoZoom(nearlyFitted, frame, true)).toEqual({ zoom: resetPhotoZoom(), animated: false });
    }
    const aboveSnap = { scale: 1.06, translateX: 0, translateY: 0 };
    expect(releasePhotoZoom(aboveSnap, frame)).toEqual(aboveSnap);
    expect(photoFitControlsEnabled(1)).toBe(false);
    expect(photoFitControlsEnabled(1.06)).toBe(true);
    expect(photoFitControlsEnabled(2)).toBe(true);
  });

  it("moves Previous and Next to the neighbor at 1x while a swipe stays locked", () => {
    const zoomed = { scale: 2.5, translateX: -40, translateY: 10 };
    expect(swipeMayChangePhoto(zoomed.scale)).toBe(false);
    expect(swipeMayChangePhoto(1)).toBe(true);
    expect(swipeMayChangePhoto(1.05)).toBe(true);

    expect(stepPhotoWhileZoomed(1, 3, 1)).toEqual({ index: 2, zoom: resetPhotoZoom() });
    expect(stepPhotoWhileZoomed(1, 3, -1)).toEqual({ index: 0, zoom: resetPhotoZoom() });
    expect(stepPhotoWhileZoomed(0, 3, -1)).toBeNull();
    expect(stepPhotoWhileZoomed(2, 3, 1)).toBeNull();
    expect(stepPhotoWhileZoomed(0, 1, 1)).toBeNull();
    expect(resetPhotoZoom()).not.toEqual(zoomed);

    const previous = stepPhotoWhileZoomed(1, 6, -1);
    expect(previous).toEqual({ index: 0, zoom: resetPhotoZoom() });
    expect(photoStepMotion(true)).toEqual({ zoomAnimated: false, scrollAnimated: false });
    expect(photoStepMotion(false)).toEqual({ zoomAnimated: false, scrollAnimated: true });
    expect(PHOTO_FITTED_STYLE).toEqual({
      transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
    });
  });

  it("keeps the last two-finger pinch when Android drops to one pointer before onEnd", () => {
    const twoFinger = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2.4,
      startFocalX: 30,
      startFocalY: -8,
      focalX: 36,
      focalY: -14,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    let saved = commitPinchPointers(null, { ...twoFinger, numberOfPointers: 2 });
    expect(saved).toEqual(twoFinger);

    const jumped = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2.4,
      startFocalX: 30,
      startFocalY: -8,
      focalX: 90,
      focalY: 40,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(jumped).not.toEqual(twoFinger);
    saved = commitPinchPointers(saved, { ...jumped, numberOfPointers: 1 });
    expect(saved).toEqual(twoFinger);

    const ended = settlePhotoZoom(saved ?? jumped, frame, false);
    expect(ended).toEqual({ zoom: twoFinger, animated: false });
    expect(settlePhotoZoom(saved ?? jumped, frame, true).animated).toBe(false);

    const lift = panDeltaAfterLift(80, -50, 80, -50);
    expect(lift).toEqual({ translationX: 0, translationY: 0 });
    const held = panPhoto({
      startTranslateX: twoFinger.translateX,
      startTranslateY: twoFinger.translateY,
      translationX: lift.translationX,
      translationY: lift.translationY,
      scale: twoFinger.scale,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(held.translateX).toBeCloseTo(twoFinger.translateX);
    expect(held.translateY).toBeCloseTo(twoFinger.translateY);
    const dragged = panDeltaAfterLift(95, -40, 80, -50);
    expect(dragged).toEqual({ translationX: 15, translationY: 10 });
  });

  it("logs a double tap as QC.Gesture with the resulting scale", () => {
    expect(doubleTapGestureLine(1, 2)).toBe("QC.Gesture doubletap step=1 scale=2");
    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    expect(gallery).toContain("doubleTapGestureLine(next.step, next.scale)");
    expect(gallery).toContain("console.warn");
  });

  it("logs a pinch as QC.Gesture with the resulting scale", () => {
    expect(pinchGestureLine(2)).toBe("QC.Gesture pinch scale=2");
    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const finalize = gallery.slice(gallery.indexOf(".onFinalize("), gallery.indexOf("const pan = Gesture.Pan()"));
    expect(finalize).toContain("pinchGestureLine(settled.scale)");
    const debugGate = finalize.indexOf("if (PHOTO_GESTURE_DEBUG)");
    const logCall = finalize.indexOf("runOnJS(warnGesture)(pinchGestureLine(settled.scale))");
    expect(debugGate).toBeGreaterThanOrEqual(0);
    expect(logCall).toBeGreaterThan(finalize.indexOf("}", debugGate));
  });

  it("lets a double tap through the pager and logs the native gesture", () => {
    expect(viewerGestureWiring()).toEqual({
      rootInsideModal: true,
      exclusive: ["doubleTap", "singleTap"],
      simultaneous: ["pinch", "pan", "taps"],
      pagerSimultaneousWith: "doubleTap",
      panWaitsFor: "doubleTap",
      pinchWaitsFor: "doubleTap",
    });
    expect(PHOTO_GESTURE_DEBUG).toBe(false);
    expect(photoGestureDebugEnabled(undefined)).toBe(false);
    expect(photoGestureDebugEnabled("1")).toBe(true);
    expect(photoGestureDebugEnabled("true")).toBe(true);
    expect(
      photoGestureDebugLine({
        gesture: "pinch",
        state: "pointer",
        pointers: 1,
        focalX: 90,
        focalY: 40,
        scale: 2.4,
        translateX: -36,
        translateY: 5.2,
        frozen: true,
      }),
    ).toBe("pinch pointer pointers 1 focal 90.0,40.0 scale 2.40 translate -36.0,5.2 frozen");
    expect(
      photoGestureDebugLine({
        gesture: "pan",
        state: "move",
        pointers: 1,
        focalX: 0,
        focalY: 0,
        scale: 2.59,
        translateX: 131.2,
        translateY: -52,
        frozen: false,
        baseScale: 2.59,
        baseTranslateX: 131.2,
        baseTranslateY: -52,
        appliedX: 18,
        appliedY: -6,
        renderedScale: 2.59,
        renderedX: 149.2,
        renderedY: -58,
      }),
    ).toBe(
      "pan move pointers 1 focal 0.0,0.0 scale 2.59 translate 131.2,-52.0 base scale 2.59 translate 131.2,-52.0 applied 18.0,-6.0 rendered scale 2.59 translate 149.2,-58.0",
    );
    expect(photoGestureDebugHistory("gesture log", "pinch pointer")).toBe("pinch pointer");
    expect(photoGestureDebugHistory("pinch pointer\npan activate", "pan move", 2)).toBe("pan activate\npan move");
  });

  it("does not let a one-pointer pinch begin hold the double tap", () => {
    const oneFinger = [
      { action: "down" as const, pointers: 1 },
      { action: "up" as const, pointers: 1 },
      { action: "down" as const, pointers: 1 },
      { action: "up" as const, pointers: 1 },
    ];
    expect(singlePointerPinchClaim(oneFinger, "hold-until-lift")).toEqual({ pinch: "ended", tap: "blocked" });
    expect(singlePointerPinchClaim(oneFinger, "release")).toEqual({ pinch: "failed", tap: "open" });
    expect(pinchPointerDecision(1, false)).toBe("fail");
    expect(pinchPointerDecision(2, false)).toBe("activate");
    expect(pinchPointerDecision(1, true)).toBe("freeze");
    expect(pinchPointerDecision(0, false)).toBe("fail");
  });

  it("recognizes a one-finger double-tap without a second pointer", () => {
    const lone = singlePointerDoubleTap([
      { action: "down", pointers: 1, distance: 0, zoomed: false },
      { action: "up", pointers: 1, distance: 0, zoomed: false },
      { action: "down", pointers: 1, distance: 2, zoomed: false },
      { action: "up", pointers: 1, distance: 2, zoomed: false },
    ]);
    expect(lone).toEqual({ tap: "recognized", pan: "idle", pinch: "idle" });

    const anchored = singlePointerDoubleTap([
      { action: "down", pointers: 1, distance: 0, zoomed: false },
      { action: "pointer-down", pointers: 2, distance: 4, zoomed: false },
    ]);
    expect(anchored.tap).toBe("failed");
    expect(anchored.pinch).toBe("active");

    const shortDrag = singlePointerDoubleTap([
      { action: "down", pointers: 1, distance: 0, zoomed: true },
      { action: "move", pointers: 1, distance: PHOTO_PAN_ACTIVE_OFFSET, zoomed: true },
    ]);
    expect(shortDrag).toEqual({ tap: "waiting", pan: "idle", pinch: "idle" });

    const panAfterPinch = singlePointerDoubleTap([
      { action: "down", pointers: 1, distance: 0, zoomed: true },
      { action: "move", pointers: 1, distance: PHOTO_DOUBLE_TAP_MAX_DISTANCE + 1, zoomed: true },
    ]);
    expect(panAfterPinch).toEqual({ tap: "failed", pan: "active", pinch: "idle" });

    const pageAtFit = singlePointerDoubleTap([
      { action: "down", pointers: 1, distance: 0, zoomed: false },
      { action: "move", pointers: 1, distance: 80, zoomed: false },
    ]);
    expect(pageAtFit).toEqual({ tap: "failed", pan: "idle", pinch: "idle" });
  });

  it("pans with the leftover finger as soon as the other one lifts", () => {
    const liftThenDrag = [
      { action: "pointer-down" as const, pointers: 2, drag: 0, zoomed: true },
      { action: "pointer-up" as const, pointers: 1, drag: 0, zoomed: true },
      { action: "move" as const, pointers: 1, drag: 3, zoomed: true },
    ];
    expect(panAfterPinchLift(liftThenDrag, "fail-second-pointer")).toEqual({ pan: "failed", translation: 0 });
    expect(panAfterPinchLift(liftThenDrag)).toEqual({ pan: "active", translation: 3 });
    expect(leftoverPanDecision({ touches: 1, previousTouches: 2, zoomed: true, drag: 0 })).toBe("activate");
    expect(leftoverPanDecision({ touches: 1, previousTouches: 1, zoomed: true, drag: PHOTO_PAN_ACTIVE_OFFSET - 1 })).toBe("wait");
    expect(leftoverPanDecision({ touches: 1, previousTouches: 1, zoomed: true, drag: PHOTO_PAN_ACTIVE_OFFSET })).toBe("activate");
    expect(leftoverPanDecision({ touches: 2, previousTouches: 1, zoomed: false, drag: 12 })).toBe("ignore");
    expect(leftoverPanDecision({ touches: 1, previousTouches: 1, zoomed: false, drag: 80 })).toBe("ignore");
    expect(panAfterPinchLift([
      { action: "move", pointers: 1, drag: 12, zoomed: false },
      { action: "pointer-down", pointers: 2, drag: 0, zoomed: true },
      { action: "pointer-up", pointers: 1, drag: 0, zoomed: true },
      { action: "move", pointers: 1, drag: 4, zoomed: true },
    ])).toEqual({ pan: "active", translation: 4 });
  });

  it("continues a pinch when the second finger comes back", () => {
    const held = { scale: 2, translateX: -36, translateY: 5.2 };
    const jumped = { scale: 2.8, translateX: 90, translateY: 40 };
    let saved = commitPinchPointers(null, { ...held, numberOfPointers: 2 });
    saved = commitPinchPointers(saved, { ...jumped, numberOfPointers: 1 });
    expect(saved).toEqual(held);
    saved = commitPinchPointers(saved, { ...held, numberOfPointers: 2 });
    expect(saved).toEqual(held);
    expect(pinchPointerDecision(1, true)).toBe("freeze");
    expect(
      singlePointerPinchClaim(
        [
          { action: "pointer-down", pointers: 2 },
          { action: "pointer-up", pointers: 1 },
          { action: "pointer-down", pointers: 2 },
        ],
        "release",
      ).pinch,
    ).toBe("active");
  });

  it("holds the translation when one finger lifts and when it returns", () => {
    const pinch = applyFocalZoom({
      startScale: 1,
      startTranslateX: 0,
      startTranslateY: 0,
      nextScale: 2,
      startFocalX: 0,
      startFocalY: 0,
      focalX: 10,
      focalY: 4,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    const events = [
      { action: "pinch" as const, pointers: 2, eventScale: 2, focalX: 10, focalY: 4, panX: 36, panY: -12, fingerX: 160, fingerY: 90 },
      { action: "lift" as const, pointers: 1, eventScale: 2, focalX: 90, focalY: 40, panX: 36, panY: -12, fingerX: 160, fingerY: 90 },
      { action: "move" as const, pointers: 1, eventScale: 2, focalX: 90, focalY: 40, panX: 54, panY: -6, fingerX: 178, fingerY: 96 },
      { action: "retouch" as const, pointers: 2, eventScale: 2, focalX: 16, focalY: 8, panX: 54, panY: -6, fingerX: 178, fingerY: 96 },
      { action: "pinch" as const, pointers: 2, eventScale: 2.5, focalX: 16, focalY: 8, panX: 54, panY: -6, fingerX: 178, fingerY: 96 },
    ];
    // aea55f5 keeps the finger's screen position as the pan baseline, because onStart
    // still sees two pointers and skips the reset. The returning pinch then writes
    // the old origin over the pan.
    const stale = photoPointerHandoff(events, frame, "aea55f5");
    expect(stale[0]).toEqual(pinch);
    expect(stale[1].translateX).not.toBeCloseTo(pinch.translateX);
    expect(stale[3].translateX).not.toBeCloseTo(stale[2].translateX);

    const held = photoPointerHandoff(events, frame);
    expect(held[0]).toEqual(pinch);
    expect(held[1].translateX).toBeCloseTo(held[0].translateX);
    expect(held[1].translateY).toBeCloseTo(held[0].translateY);
    expect(held[1].scale).toBeCloseTo(held[0].scale);
    expect(held[2].translateX - held[1].translateX).toBeCloseTo(18);
    expect(held[2].translateY - held[1].translateY).toBeCloseTo(6);
    expect(held[2].scale).toBeCloseTo(held[1].scale);
    expect(held[3].translateX).toBeCloseTo(held[2].translateX);
    expect(held[3].translateY).toBeCloseTo(held[2].translateY);
    expect(held[3].scale).toBeCloseTo(held[2].scale);
    expect(held[4].scale).toBeCloseTo(2.5);
    expect(held[4].translateX).toBeCloseTo(31);
    expect(held[4].translateY).toBeCloseTo(10.5);

    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const pinchGesture = gallery.slice(gallery.indexOf("const pinch = Gesture.Pinch()"), gallery.indexOf("const pan = Gesture.Pan()"));
    const panGesture = gallery.slice(gallery.indexOf("const pan = Gesture.Pan()"), gallery.indexOf("const singleTap"));
    const panStart = panGesture.slice(panGesture.indexOf(".onStart("), panGesture.indexOf(".onUpdate("));
    expect(pinchGesture).toContain("pinchGestureUpdate");
    expect(pinchGesture).toContain("pinchGestureStart");
    expect(panStart).not.toContain("!== 1");
    expect(panGesture).toContain("panAnchorX");
    expect(panGesture).not.toContain("panBaseX.value = touch.x");
  });

  it("keeps the rendered scale and translate equal to the frozen pinch across the lift", () => {
    const events = [
      { action: "pinch" as const, pointers: 2, eventScale: 2.59, focalX: 10, focalY: 4, panX: 36, panY: -12, fingerX: 160, fingerY: 90 },
      { action: "lift" as const, pointers: 1, eventScale: 2.59, focalX: -53.8, focalY: 309.8, panX: 36, panY: -12, fingerX: 160, fingerY: 90 },
    ];
    const handed = photoPointerHandoff(events, frame);
    const frozen = handed[0];
    const rendered = handed[1];
    expect(rendered.scale).toBeCloseTo(frozen.scale);
    expect(rendered.scale).toBeCloseTo(2.59);
    expect(rendered.translateX).toBeCloseTo(frozen.translateX);
    expect(rendered.translateY).toBeCloseTo(frozen.translateY);

    const reset = photoPointerHandoff(events, frame, "stale-base-scale");
    expect(reset[1].scale).toBeCloseTo(1);
    expect(reset[1].scale).not.toBeCloseTo(frozen.scale);

    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const panGesture = gallery.slice(gallery.indexOf("const pan = Gesture.Pan()"), gallery.indexOf("const singleTap"));
    const panUpdate = panGesture.slice(panGesture.indexOf(".onUpdate("));
    expect(panUpdate).not.toMatch(/scaleSv\.value\s*=/);
    expect(panUpdate).not.toMatch(/savedScale\.value\s*=/);
    expect(panUpdate).toContain("scale: savedScale.value");
    expect(panGesture).not.toContain("originScale");
    expect(panGesture).toContain('runOnJS(tracePan)');
    expect(panUpdate).toContain("scaleSv.value");
    expect(panUpdate).toContain("txSv.value");
    expect(panUpdate).toContain("tySv.value");
  });

  it("keeps an already zoomed photo still when a second pinch starts after a full lift", () => {
    const zoomed = { scale: 2.36, translateX: 95.6, translateY: -146.3 };
    const tall = { width: 400, height: 500 };
    const frames = repeatPinchZoom(
      zoomed,
      [
        { action: "begin", pointers: 2, eventScale: 1, focalX: 12, focalY: -8 },
        { action: "update", pointers: 2, eventScale: 1, focalX: 12, focalY: -8 },
        { action: "finalize", pointers: 0, eventScale: 1, focalX: 0, focalY: 0 },
        { action: "begin", pointers: 2, eventScale: 0, focalX: 20, focalY: 6 },
        { action: "activate", pointers: 2, eventScale: 0, focalX: 20, focalY: 6 },
        { action: "update", pointers: 2, eventScale: 0, focalX: 20, focalY: 6 },
        { action: "freeze", pointers: 1, eventScale: 0, focalX: -37.3, focalY: 171.9 },
        { action: "finalize", pointers: 0, eventScale: 0, focalX: 0, focalY: 0 },
      ],
      tall,
    );
    const secondBegin = frames[3];
    const frozen = frames[6];
    const ended = frames[7];
    expect(secondBegin.scale).toBeCloseTo(zoomed.scale);
    expect(secondBegin.translateX).toBeCloseTo(zoomed.translateX);
    expect(secondBegin.translateY).toBeCloseTo(zoomed.translateY);
    expect(frozen.scale).toBeCloseTo(zoomed.scale);
    expect(frozen.translateX).toBeCloseTo(zoomed.translateX);
    expect(frozen.translateY).toBeCloseTo(zoomed.translateY);
    expect(ended.scale).toBeCloseTo(zoomed.scale);
    expect(ended.translateX).toBeCloseTo(zoomed.translateX);
    expect(ended.translateY).toBeCloseTo(zoomed.translateY);
    expect(ended).not.toEqual(resetPhotoZoom());

    const grown = repeatPinchZoom(
      zoomed,
      [
        { action: "begin", pointers: 2, eventScale: 1, focalX: 0, focalY: 0 },
        { action: "update", pointers: 2, eventScale: 1, focalX: 0, focalY: 0 },
        { action: "update", pointers: 2, eventScale: 1.25, focalX: 0, focalY: 0 },
      ],
      tall,
    );
    expect(grown[1].scale).toBeCloseTo(zoomed.scale);
    expect(grown[2].scale).toBeCloseTo(zoomed.scale * 1.25);

    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const pinch = gallery.slice(gallery.indexOf("const pinch = Gesture.Pinch()"), gallery.indexOf("const pan = Gesture.Pan()"));
    const begin = pinch.slice(pinch.indexOf(".onBegin("), pinch.indexOf(".onStart("));
    const start = pinch.slice(pinch.indexOf(".onStart("), pinch.indexOf(".onUpdate("));
    const activate = pinch.slice(pinch.indexOf(".onTouchesDown("), pinch.indexOf(".onTouchesMove("));
    const finalize = pinch.slice(pinch.indexOf(".onFinalize("));
    expect(begin).toContain("pinchGestureBegin");
    expect(begin).not.toContain("seedPinch");
    expect(begin).not.toContain("allTouches");
    expect(start).toContain("pinchGestureStart");
    expect(activate).toContain("pinchGestureTouchesDown");
    expect(activate).not.toContain("allTouches");
    expect(activate).not.toContain("seedPinch");
    expect(finalize).not.toContain("resetPhotoZoom");
    expect(pinch).toContain("pinchGestureUpdate");
    expect(pinch).toContain("if (!step.writeTrack)");
  });

  it("keeps a fitted photo still on the first pinch", () => {
    const frame = { width: 400, height: 500 };
    const fitted = resetPhotoZoom();
    // onBegin is the first finger. Its focal is not a pinch, and it must not throw.
    expect(pinchGestureBegin(Number.NaN, Number.NaN, 1)).toBe(false);
    expect(pinchGestureBegin(0, 0, 1)).toBe(true);

    // The second finger activates. The touch event may not include allTouches.
    expect(pinchGestureTouchesDown(1, false)).toBe(false);
    expect(pinchGestureTouchesDown(2, false)).toBe(true);

    let track = pinchGestureStart(fitted, Number.NaN, 240, 2, frame);
    expect(track.savedScale).toBe(1);
    expect(track.savedTranslateX).toBe(0);
    expect(track.savedTranslateY).toBe(0);
    expect(track.originEventScale).toBe(1);
    expect(track.anchored).toBe(false);
    expect(Number.isFinite(track.originFocalX)).toBe(true);
    expect(finitePinchFocal(Number.NaN)).toBe(0);

    const ignored = [
      { pointers: 2, eventScale: 0, focalX: 0, focalY: 0 },
      { pointers: 2, eventScale: 0.02, focalX: 0, focalY: 0 },
    ];
    let rendered = fitted;
    for (const sample of ignored) {
      const step = pinchGestureUpdate(track, sample, frame);
      track = step.track;
      expect(step.writeTrack).toBe(true);
      expect(step.commit).toBe(false);
      expect(step.zoom.scale).toBe(1);
      expect(track.anchored).toBe(false);
      if (step.commit) rendered = step.zoom;
    }
    expect(rendered).toEqual(fitted);
    expect(0.02).toBeLessThan(PINCH_FIRST_SAMPLE_MIN);

    const baseline = pinchGestureUpdate(track, { pointers: 2, eventScale: 1, focalX: 0, focalY: 0 }, frame);
    track = baseline.track;
    if (baseline.commit) rendered = baseline.zoom;
    expect(rendered.scale).toBeCloseTo(1);
    expect(rendered.translateX).toBeCloseTo(0);
    expect(rendered.translateY).toBeCloseTo(0);
    expect(track.anchored).toBe(true);

    const grown = pinchGestureUpdate(track, { pointers: 2, eventScale: 1.25, focalX: 0, focalY: 0 }, frame);
    expect(grown.commit).toBe(true);
    expect(grown.zoom.scale).toBeCloseTo(1.25);
    expect(grown.zoom.translateX).toBeCloseTo(0);
    expect(grown.zoom.translateY).toBeCloseTo(0);

    const nanFocal = pinchGestureUpdate(
      pinchGestureStart(fitted, Number.NaN, Number.NaN, 2, frame),
      { pointers: 2, eventScale: 1, focalX: Number.NaN, focalY: Number.NaN },
      frame,
    );
    expect(Number.isFinite(nanFocal.zoom.translateX)).toBe(true);
    expect(Number.isFinite(nanFocal.zoom.translateY)).toBe(true);
    expect(nanFocal.zoom.scale).toBeCloseTo(1);

    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const pinch = gallery.slice(gallery.indexOf("const pinch = Gesture.Pinch()"), gallery.indexOf("const pan = Gesture.Pan()"));
    expect(pinch).toContain("pinchGestureBegin(event.focalX, event.focalY, event.numberOfPointers)");
    expect(pinch).toContain("pinchGestureTouchesDown(event.numberOfTouches, pinchLive.value)");
    expect(pinch).toContain("pinchGestureStart(");
    expect(pinch).toContain("pinchGestureUpdate(");
    expect(pinch).not.toContain("allTouches");
    expect(pinch).not.toContain("seedPinchFromCurrent");
  });

  it("keeps tracking when a finger returns after a zoom-out past half", () => {
    const frame = { width: 400, height: 500 };
    const started = { scale: 4, translateX: 10, translateY: -4 };
    let track = pinchGestureStart(started, 0, 0, 2, frame);
    const opened = pinchGestureUpdate(track, { pointers: 2, eventScale: 1, focalX: 0, focalY: 0 }, frame);
    expect(opened.commit).toBe(true);
    expect(opened.zoom.scale).toBeCloseTo(started.scale);
    track = opened.track;

    const zoomedOut = pinchGestureUpdate(track, { pointers: 2, eventScale: 0.4, focalX: 0, focalY: 0 }, frame);
    expect(zoomedOut.commit).toBe(true);
    expect(zoomedOut.zoom.scale).toBeCloseTo(started.scale * 0.4);
    expect(zoomedOut.zoom.scale).toBeLessThan(started.scale * 0.5);
    expect(0.4).toBeLessThan(PINCH_FIRST_SAMPLE_MIN);
    track = zoomedOut.track;
    const held = zoomedOut.zoom.scale;

    // The gallery stores the lift as a pointer count. The pinch stays anchored.
    const lifted = pinchGestureUpdate(track, { pointers: 1, eventScale: 0.4, focalX: 0, focalY: 0 }, frame);
    expect(lifted.writeTrack).toBe(false);
    expect(lifted.commit).toBe(false);
    track = { ...track, lastPointers: lifted.track.lastPointers };
    expect(track.anchored).toBe(true);
    expect(track.lastPointers).toBe(1);

    const returned = pinchGestureUpdate(track, { pointers: 2, eventScale: 0.35, focalX: 0, focalY: 0 }, frame);
    expect(returned.commit).toBe(true);
    expect(returned.zoom.scale).toBeCloseTo(held);
    track = returned.track;

    const continued = pinchGestureUpdate(track, { pointers: 2, eventScale: 0.25, focalX: 0, focalY: 0 }, frame);
    expect(continued.commit).toBe(true);
    expect(continued.zoom.scale).toBeCloseTo(held * (0.25 / 0.35));
    expect(continued.zoom.scale).not.toBeCloseTo(started.scale * 0.25);
  });

  it("rebases the pinch when a second finger comes back", () => {
    expect(shouldRebasePinch(1, 2)).toBe(true);
    expect(shouldRebasePinch(0, 2)).toBe(true);
    expect(shouldRebasePinch(2, 2)).toBe(false);
    expect(shouldRebasePinch(2, 1)).toBe(false);
    expect(pinchScaleRatio(2, 2)).toBe(1);
    expect(pinchScaleRatio(3, 2)).toBe(1.5);
    expect(pinchScaleRatio(0, 2)).toBe(1);

    const saved = { scale: 2, translateX: -36, translateY: 5.2 };
    const ratio = pinchScaleRatio(2, 2);
    const rebased = applyFocalZoom({
      startScale: saved.scale,
      startTranslateX: saved.translateX,
      startTranslateY: saved.translateY,
      nextScale: saved.scale * ratio,
      startFocalX: 80,
      startFocalY: 20,
      focalX: 80,
      focalY: 20,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(rebased.scale).toBe(saved.scale);
    expect(rebased.translateX).toBeCloseTo(saved.translateX);
    expect(rebased.translateY).toBeCloseTo(saved.translateY);
  });

  it("announces a button zoom as a percent", () => {
    expect(zoomLevelAnnouncement(2)).toBe("Zoomed to 200 percent");
    expect(zoomLevelAnnouncement(2.5)).toBe("Zoomed to 250 percent");
    expect(zoomLevelAnnouncement(1)).toBe("Zoomed to 100 percent");
    expect(zoomLevelAnnouncement(1.5)).toBe("Zoomed to 150 percent");
    expect(zoomLevelAnnouncement(4)).toBe("Zoomed to 400 percent");
  });
});

describe("full-size photo zoom controls", () => {
  const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");

  it("keeps the zoom buttons and announces the level", () => {
    expect(gallery).toContain('label="Zoom in"');
    expect(gallery).toContain('label="Zoom out"');
    expect(gallery).toContain('label="Fit"');
    expect(gallery).toContain(">Previous<");
    expect(gallery).toContain(">Next<");
    expect(gallery).toContain("Close full size photo");
    expect(gallery).toContain("zoomLevelAnnouncement");
    expect(gallery).toContain("AccessibilityInfo.announceForAccessibility");
    expect(gallery).toContain("announceZoom");
  });

  it("defines reset before the worklets that call it", () => {
    const zoom = readFileSync("src/components/photoZoom.ts", "utf8");
    const resetAt = zoom.indexOf("function resetPhotoZoom");
    expect(resetAt).toBeGreaterThan(0);
    expect(resetAt).toBeLessThan(zoom.indexOf("function doubleTapPhotoZoom"));
    expect(resetAt).toBeLessThan(zoom.indexOf("function releasePhotoZoom"));
  });

  it("declares a worklet's callees before the worklet in the same file", () => {
    const modules = gestureWorkletModules("src");
    const paths = modules.map((file) => file.path);
    expect(paths).toContain("src/components/photoZoom.ts");
    expect(paths).toContain("src/components/PhotoGallery.tsx");
    expect(paths).toContain("src/components/photoViewer.ts");
    // Vitest hoists function declarations, so a later helper still runs here.
    // The worklet plugin captures the closure at module load and does not hoist,
    // so the same call is undefined on the UI thread.
    const violations = modules.flatMap((file) =>
      workletForwardCalls(file.source).map((call) => `${file.path}: ${call.caller} calls ${call.callee}`),
    );
    expect(violations).toEqual([]);
  });

  it("uses pinch, pan, and double-tap, and resets zoom when the photo changes", () => {
    expect(gallery).toContain("Gesture.Pinch()");
    expect(gallery).toContain("Gesture.Pan()");
    expect(gallery).toContain("Gesture.Exclusive(doubleTap, singleTap)");
    expect(gallery).toContain("Gesture.Simultaneous(pinch, pan, taps)");
    expect(gallery).toContain("simultaneousHandlers={[doubleTapRef, panRef]}");
    expect(gallery).not.toContain("waitFor={doubleTapRef}");
    expect(gallery).toContain("requireExternalGestureToFail(doubleTap)");
    expect(gallery).toContain("activeOffsetX([-PHOTO_PAN_ACTIVE_OFFSET, PHOTO_PAN_ACTIVE_OFFSET])");
    expect(gallery).not.toContain("maxPointers(1)");
    expect(gallery).toContain("pinchPointerDecision");
    expect(gallery).toContain("leftoverPanDecision");
    expect(gallery).toContain("pinchGestureUpdate");
    expect(gallery).toContain("pinchGestureStart");
    expect(gallery).toContain("manualActivation(true)");
    const pinchBegin = gallery.slice(gallery.indexOf("const pinch = Gesture.Pinch()"), gallery.indexOf("const pan = Gesture.Pan()"));
    expect(pinchBegin).toContain("pinchGestureTouchesDown(event.numberOfTouches, pinchLive.value)");
    expect(pinchBegin).toContain('pinchPointerDecision(event.numberOfTouches, pinchLive.value) === "fail"');
    expect(pinchBegin.slice(pinchBegin.indexOf(".onBegin("), pinchBegin.indexOf(".onStart("))).not.toContain("setPinching");
    expect(pinchBegin).toContain("if (!step.writeTrack)");
    expect(gallery).toContain("disallowInterruption={false}");
    expect(gallery).toContain("numberOfTaps(2)");
    expect(gallery).toContain("maxDelay(PHOTO_DOUBLE_TAP_MAX_DELAY)");
    expect(gallery).toContain("maxDistance(PHOTO_DOUBLE_TAP_MAX_DISTANCE)");
    expect(readFileSync("src/components/photoZoom.ts", "utf8")).toContain("commitPinchPointers");
    expect(gallery).toContain("panDeltaAfterLift");
    expect(gallery).toContain("numberOfPointers");
    expect(gallery).toContain("PHOTO_GESTURE_DEBUG");
    expect(gallery).toContain("photoGestureDebugLine");
    const modal = gallery.slice(gallery.indexOf("<Modal"), gallery.lastIndexOf("</Modal>"));
    expect(modal.indexOf("<GestureHandlerRootView")).toBeGreaterThan(0);
    expect(gallery).toContain("settlePhotoZoom");
    expect(gallery).toContain("stepPhotoWhileZoomed");
    expect(gallery).toContain("photoStepMotion");
    expect(gallery).toContain("PHOTO_FITTED_STYLE");
    expect(gallery).toContain("itemIndex === index ? zoomStyle : PHOTO_FITTED_STYLE");
    expect(gallery).not.toContain("zoomStyle : null");
    expect(gallery).toContain("disabled={!photoFitControlsEnabled(scale)}");
    const pageTo = gallery.slice(gallery.indexOf("function pageTo"), gallery.indexOf("function onViewerDragEnd"));
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeGreaterThanOrEqual(0);
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeLessThan(pageTo.indexOf("adoptViewerPage(moved.index)"));
    expect(gallery).toContain("swipeMayChangePhoto");
    expect(gallery).toContain("scrollEnabled={paging && !pinching}");
    expect(gallery).not.toContain("|| !paging");
    expect(readFileSync("src/components/photoZoom.ts", "utf8")).toContain("applyFocalZoom");
    expect(gallery).toContain("doubleTapPhotoZoom");
    expect(gallery).toContain("panPhoto");
    expect(gallery).toContain("resetPhotoZoom");
    expect(gallery).toContain("useReducedMotion");
    expect(gallery).toContain("withSpring");
    expect(gallery).toContain("PHOTO_ZOOM_SPRING");
    expect(gallery).toContain("photoPagingLocked");
  });

  it("keeps gesture-callback helpers on the UI thread or behind runOnJS", () => {
    const gallery = readFileSync("src/components/PhotoGallery.tsx", "utf8");
    const zoom = readFileSync("src/components/photoZoom.ts", "utf8");
    const worklets = workletDirectives(`${zoom}\n${gallery}`);
    expect(worklets.get("pinchPointerDecision")).toBe(true);
    expect(worklets.get("leftoverPanDecision")).toBe(true);
    expect(worklets.get("finitePinchFocal")).toBe(true);
    expect(worklets.get("pinchGestureBegin")).toBe(true);
    expect(worklets.get("pinchGestureTouchesDown")).toBe(true);
    expect(worklets.get("pinchGestureStart")).toBe(true);
    expect(worklets.get("pinchGestureUpdate")).toBe(true);
    expect(worklets.get("seedPinchTrack")).toBe(true);
    expect(worklets.get("pinchTrackZoom")).toBe(true);
    expect(worklets.get("finalizePinchTrack")).toBe(true);
    expect(worklets.get("readPinchTrack")).toBe(true);
    expect(worklets.get("writePinchTrack")).toBe(true);
    expect(worklets.get("focalFromCenter")).toBe(true);
    expect(worklets.get("panAfterPinchLift")).toBe(false);
    expect(worklets.get("singlePointerPinchClaim")).toBe(false);
    expect(worklets.get("photoGestureDebugLine")).toBe(false);

    const callbacks = gestureCallbacks(gallery);
    expect(callbacks.map((callback) => callback.name)).toEqual([
      "onTouchesDown",
      "onEnd",
      "onTouchesDown",
      "onTouchesMove",
      "onTouchesUp",
      "onBegin",
      "onStart",
      "onUpdate",
      "onFinalize",
      "onTouchesDown",
      "onTouchesMove",
      "onTouchesUp",
      "onStart",
      "onUpdate",
    ]);

    // ef7f17c passed an arrow defined inside the worklet. That arrow is itself a
    // worklet, so setState still ran on the UI thread and the phone crashed.
    const crashedOnDevice = `
      .onStart((event) => {
        runOnJS((value: boolean) => {
          gestureBridge.current.setPinching(value);
        })(true);
      })
      .onEnd((event) => {
        runOnJS((zoom: PhotoZoom) => {
          gestureBridge.current.finishZoom(zoom);
        })(zoom);
      })
    `;
    const deviceCrash = gestureThreadViolations(crashedOnDevice, worklets);
    expect(deviceCrash.some((violation) => violation.includes("setPinching"))).toBe(true);
    expect(deviceCrash.some((violation) => violation.includes("finishZoom"))).toBe(true);

    expect(gestureThreadViolations(gallery, worklets)).toEqual([]);

    const outside = galleryWithoutGestureCallbacks(gallery, callbacks);
    expect(outside).not.toContain("manager.activate");
    expect(outside).not.toContain("manager.fail");
    for (const callback of callbacks) {
      expect(callback.body).not.toMatch(/console\.log\s*\(/);
      expect(callback.body).not.toMatch(/setGestureDebug\s*\(/);
      expect(callback.body).not.toMatch(/setPinching\s*\(/);
    }

    expect(gallery).toContain("class ViewerErrorBoundary");
    expect(gallery).toContain("componentDidCatch");
    expect(gallery).toContain("this.state.error.message");
    expect(gallery.indexOf("<ViewerErrorBoundary")).toBeGreaterThanOrEqual(0);
    expect(gallery.indexOf("<ViewerErrorBoundary")).toBeLessThan(gallery.indexOf("<FullSizeViewer"));
    const boundary = gallery.slice(gallery.indexOf("class ViewerErrorBoundary"), gallery.indexOf("function FullSizeViewer"));
    expect(boundary).toContain("styles.gestureDebug");
    expect(boundary).toContain("if (!this.props.debug) return null");
  });
});

const GESTURE_CALLBACK_NAMES = new Set([
  "onTouchesDown",
  "onTouchesMove",
  "onTouchesUp",
  "onTouchesCancelled",
  "onBegin",
  "onStart",
  "onUpdate",
  "onEnd",
  "onFinalize",
  "onChange",
]);

const UI_THREAD_CALLS = new Set([
  "runOnJS",
  "scheduleOnRN",
  "Math.sqrt",
  "Math.abs",
  "Math.min",
  "Math.max",
  "Math.round",
  "Number.isNaN",
  "Number.isFinite",
  "manager.activate",
  "manager.fail",
  "manager.begin",
  "manager.end",
]);

const STATEMENT_KEYWORDS = new Set(["if", "for", "while", "switch", "catch", "return", "function", "typeof", "new"]);

type WorkletFunction = {
  name: string;
  start: number;
  bodyOpen: number;
  bodyClose: number;
  worklet: boolean;
  parent: WorkletFunction | null;
};

/** Source files that define a worklet or build a gesture. Tests are not modules. */
function gestureWorkletModules(root: string): { path: string; source: string }[] {
  const found: { path: string; source: string }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      if (entry === "vendor" || entry === "node_modules") continue;
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!/\.(ts|tsx)$/.test(entry) || /\.test\.tsx?$/.test(entry)) continue;
      const source = readFileSync(path, "utf8");
      if (!source.includes('"worklet"') && !source.includes("Gesture.")) continue;
      found.push({ path: path.split("\\").join("/"), source });
    }
  };
  walk(root);
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

function functionDeclarations(source: string): WorkletFunction[] {
  const found: WorkletFunction[] = [];
  let i = 0;
  while (i < source.length) {
    const skipped = skipLiteralOrComment(source, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (isIdentStart(source[i])) {
      const ident = readIdent(source, i);
      if (ident.name === "function") {
        const nameAt = skipTrivia(source, ident.end);
        if (isIdentStart(source[nameAt])) {
          const name = readIdent(source, nameAt);
          const open = functionBodyOpen(source, name.end);
          if (open !== null) {
            const bodyClose = matchBracket(source, open, "{", "}");
            found.push({
              name: name.name,
              start: i,
              bodyOpen: open,
              bodyClose,
              worklet: firstStatementIsWorklet(source, open),
              parent: null,
            });
            i = open + 1;
            continue;
          }
        }
      }
      i = ident.end;
      continue;
    }
    i += 1;
  }
  for (const decl of found) {
    let parent: WorkletFunction | null = null;
    for (const other of found) {
      if (other === decl) continue;
      if (other.bodyOpen < decl.start && decl.bodyClose < other.bodyClose) {
        if (!parent || other.bodyOpen > parent.bodyOpen) parent = other;
      }
    }
    decl.parent = parent;
  }
  return found;
}

/**
 * A worklet closure is captured when that worklet is initialized.
 * A function declared later in the same scope is still in the temporal dead zone.
 */
function workletForwardCalls(source: string): { caller: string; callee: string }[] {
  const decls = functionDeclarations(source);
  const violations: { caller: string; callee: string }[] = [];
  const seen = new Set<string>();
  const callers: { name: string; start: number; body: string; parent: WorkletFunction | null }[] = [];
  for (const decl of decls) {
    if (!decl.worklet) continue;
    callers.push({
      name: decl.name,
      start: decl.start,
      body: sourceTextOutsideNested(source, decl, decls),
      parent: decl.parent,
    });
  }
  for (const callback of gestureCallbacks(source)) {
    let parent: WorkletFunction | null = null;
    for (const decl of decls) {
      if (decl.bodyOpen < callback.start && callback.end < decl.bodyClose) {
        if (!parent || decl.bodyOpen > parent.bodyOpen) parent = decl;
      }
    }
    callers.push({ name: `Gesture.${callback.name}`, start: callback.start, body: callback.body, parent });
  }
  for (const caller of callers) {
    for (const call of callsIn(caller.body)) {
      if (call.callee.includes(".")) continue;
      const sameScope = decls.filter((decl) => decl.name === call.callee && decl.parent === caller.parent);
      const earlier = sameScope.some((decl) => decl.start < caller.start);
      const later = sameScope.some((decl) => decl.start > caller.start);
      if (earlier || !later) continue;
      const key = `${caller.name} ${call.callee}`;
      if (seen.has(key)) continue;
      seen.add(key);
      violations.push({ caller: caller.name, callee: call.callee });
    }
  }
  return violations;
}

function sourceTextOutsideNested(source: string, caller: WorkletFunction, decls: WorkletFunction[]): string {
  const nested = decls
    .filter((decl) => decl.parent === caller)
    .sort((a, b) => a.start - b.start);
  let text = "";
  let cursor = caller.bodyOpen + 1;
  for (const child of nested) {
    text += source.slice(cursor, child.start);
    cursor = child.bodyClose + 1;
  }
  return text + source.slice(cursor, caller.bodyClose);
}

function workletDirectives(source: string): Map<string, boolean> {
  const found = new Map<string, boolean>();
  let i = 0;
  while (i < source.length) {
    const skipped = skipLiteralOrComment(source, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (isIdentStart(source[i])) {
      const ident = readIdent(source, i);
      if (ident.name === "function") {
        const nameAt = skipTrivia(source, ident.end);
        if (isIdentStart(source[nameAt])) {
          const name = readIdent(source, nameAt);
          const open = functionBodyOpen(source, name.end);
          if (open !== null) {
            found.set(name.name, firstStatementIsWorklet(source, open));
            i = open + 1;
            continue;
          }
        }
      }
      i = ident.end;
      continue;
    }
    i += 1;
  }
  return found;
}

function gestureCallbacks(source: string): { name: string; body: string; start: number; end: number }[] {
  const found: { name: string; body: string; start: number; end: number }[] = [];
  let i = 0;
  while (i < source.length) {
    const skipped = skipLiteralOrComment(source, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (source[i] === "." && isIdentStart(source[i + 1])) {
      const ident = readIdent(source, i + 1);
      const open = skipTrivia(source, ident.end);
      if (GESTURE_CALLBACK_NAMES.has(ident.name) && source[open] === "(") {
        const paramsOpen = skipTrivia(source, open + 1);
        const paramsClose = matchBracket(source, paramsOpen, "(", ")");
        const arrow = skipTrivia(source, paramsClose + 1);
        if (source.startsWith("=>", arrow)) {
          const bodyOpen = skipTrivia(source, arrow + 2);
          if (source[bodyOpen] === "{") {
            const bodyClose = matchBracket(source, bodyOpen, "{", "}");
            found.push({
              name: ident.name,
              body: source.slice(bodyOpen + 1, bodyClose),
              start: bodyOpen,
              end: bodyClose + 1,
            });
            i = bodyClose + 1;
            continue;
          }
        }
      }
    }
    i += 1;
  }
  return found;
}

function gestureThreadViolations(source: string, worklets: Map<string, boolean>): string[] {
  const violations: string[] = [];
  for (const callback of gestureCallbacks(source)) {
    const calls = callsIn(callback.body);
    for (const call of calls) {
      if (call.callee === "runOnJS" || call.callee === "scheduleOnRN") {
        if (call.jsFunction === null) {
          violations.push(
            `${callback.name}: ${call.callee} must take a JS function by name. An arrow written in the callback is a worklet, so it still calls React on the UI thread.`,
          );
        }
        continue;
      }
      if (UI_THREAD_CALLS.has(call.callee)) continue;
      const name = call.callee.includes(".") ? "" : call.callee;
      if (name && worklets.get(name) === true) continue;
      violations.push(
        `${callback.name}: ${call.callee} is not a worklet and is not the function passed to runOnJS or scheduleOnRN.`,
      );
    }
  }
  return violations;
}

function galleryWithoutGestureCallbacks(
  source: string,
  callbacks: { start: number; end: number }[],
): string {
  let cursor = 0;
  let outside = "";
  for (const callback of callbacks) {
    outside += source.slice(cursor, callback.start);
    cursor = callback.end;
  }
  return outside + source.slice(cursor);
}

function callsIn(body: string): { callee: string; jsFunction: string | null }[] {
  const calls: { callee: string; jsFunction: string | null }[] = [];
  let i = 0;
  while (i < body.length) {
    const skipped = skipLiteralOrComment(body, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (isIdentStart(body[i])) {
      const ident = readIdent(body, i);
      if (STATEMENT_KEYWORDS.has(ident.name)) {
        i = ident.end;
        continue;
      }
      let callee = ident.name;
      let end = ident.end;
      while (true) {
        const dot = skipTrivia(body, end);
        if (body[dot] !== ".") break;
        const propAt = skipTrivia(body, dot + 1);
        if (!isIdentStart(body[propAt])) break;
        const prop = readIdent(body, propAt);
        callee += `.${prop.name}`;
        end = prop.end;
      }
      const open = skipTrivia(body, end);
      if (body[open] === "(") {
        calls.push({
          callee,
          jsFunction: callee === "runOnJS" || callee === "scheduleOnRN" ? jsFunctionArgument(body, open) : null,
        });
      }
      i = end;
      continue;
    }
    i += 1;
  }
  return calls;
}

/** The function named in runOnJS(fn). An inline arrow is not a JS function. */
function jsFunctionArgument(source: string, openParen: number): string | null {
  const start = skipTrivia(source, openParen + 1);
  if (!isIdentStart(source[start])) return null;
  const ident = readIdent(source, start);
  const after = skipTrivia(source, ident.end);
  if (source[after] === "." || source[after] === "(" || source.startsWith("=>", after)) return null;
  if (source[after] !== "," && source[after] !== ")") return null;
  return ident.name;
}

function functionBodyOpen(source: string, afterName: number): number | null {
  let i = skipTrivia(source, afterName);
  if (source[i] !== "(") return null;
  const paramsClose = matchBracket(source, i, "(", ")");
  i = skipTrivia(source, paramsClose + 1);
  if (source[i] === ":") {
    i = endOfReturnType(source, i + 1);
  }
  return source[i] === "{" ? i : null;
}

function endOfReturnType(source: string, start: number): number {
  let i = skipTrivia(source, start);
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  while (i < source.length) {
    const skipped = skipLiteralOrComment(source, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (brace === 0 && paren === 0 && bracket === 0 && source[i] === "{") {
      const close = matchBracket(source, i, "{", "}");
      const after = skipTrivia(source, close + 1);
      return source[after] === "{" ? after : i;
    }
    if (source[i] === "{") brace += 1;
    else if (source[i] === "}") brace -= 1;
    else if (source[i] === "(") paren += 1;
    else if (source[i] === ")") paren -= 1;
    else if (source[i] === "[") bracket += 1;
    else if (source[i] === "]") bracket -= 1;
    i += 1;
  }
  return i;
}

function firstStatementIsWorklet(source: string, bodyOpen: number): boolean {
  const i = skipTrivia(source, bodyOpen + 1);
  const quote = source[i];
  if (quote !== '"' && quote !== "'") return false;
  const end = source.indexOf(quote, i + 1);
  if (end < 0 || source.slice(i + 1, end) !== "worklet") return false;
  return source[skipTrivia(source, end + 1)] === ";";
}

function matchBracket(source: string, open: number, openChar: string, closeChar: string): number {
  let depth = 0;
  let i = open;
  while (i < source.length) {
    const skipped = skipLiteralOrComment(source, i);
    if (skipped !== i) {
      i = skipped;
      continue;
    }
    if (source[i] === openChar) depth += 1;
    else if (source[i] === closeChar) {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  throw new Error(`Unclosed ${openChar} at ${open}`);
}

function skipTrivia(source: string, index: number): number {
  let i = index;
  while (i < source.length) {
    if (source[i] === " " || source[i] === "\n" || source[i] === "\r" || source[i] === "\t") {
      i += 1;
      continue;
    }
    if (source.startsWith("//", i) || source.startsWith("/*", i)) {
      const skipped = skipLiteralOrComment(source, i);
      if (skipped === i) break;
      i = skipped;
      continue;
    }
    break;
  }
  return i;
}

function skipLiteralOrComment(source: string, index: number): number {
  if (source.startsWith("//", index)) {
    const next = source.indexOf("\n", index);
    return next === -1 ? source.length : next + 1;
  }
  if (source.startsWith("/*", index)) {
    const next = source.indexOf("*/", index + 2);
    return next === -1 ? source.length : next + 2;
  }
  const quote = source[index];
  if (quote === "'" || quote === '"') return skipQuoted(source, index, quote);
  if (quote === "`") return skipTemplate(source, index);
  return index;
}

function skipQuoted(source: string, index: number, quote: string): number {
  let i = index + 1;
  while (i < source.length) {
    if (source[i] === "\\") {
      i += 2;
      continue;
    }
    if (source[i] === quote) return i + 1;
    i += 1;
  }
  return source.length;
}

function skipTemplate(source: string, index: number): number {
  let i = index + 1;
  while (i < source.length) {
    if (source[i] === "\\") {
      i += 2;
      continue;
    }
    if (source[i] === "`") return i + 1;
    if (source[i] === "$" && source[i + 1] === "{") {
      i = matchBracket(source, i + 1, "{", "}") + 1;
      continue;
    }
    i += 1;
  }
  return source.length;
}

function readIdent(source: string, index: number): { name: string; end: number } {
  let i = index + 1;
  while (i < source.length && isIdentPart(source[i])) i += 1;
  return { name: source.slice(index, i), end: i };
}

function isIdentStart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z_$]/.test(char);
}

function isIdentPart(char: string): boolean {
  return /[A-Za-z0-9_$]/.test(char);
}
