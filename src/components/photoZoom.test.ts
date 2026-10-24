import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { viewerCanPage } from "@/components/photoViewer";
import {
  PHOTO_DOUBLE_TAP_MAX_DELAY,
  PHOTO_DOUBLE_TAP_MAX_DISTANCE,
  PHOTO_ZOOM_DOUBLE,
  PHOTO_ZOOM_MAX,
  PHOTO_ZOOM_MIN,
  PHOTO_ZOOM_SPRING,
  applyFocalZoom,
  clampPhotoPan,
  clampPhotoScale,
  doubleTapPhotoZoom,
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
  photoGestureDebugLine,
  leftoverPanDecision,
  panAfterPinchLift,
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
    expect(PHOTO_ZOOM_DOUBLE).toBe(2.5);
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

  it("toggles 2.5x at the tapped spot and returns to 1x from any zoom", () => {
    const zoomed = doubleTapPhotoZoom({
      scale: 1,
      translateX: 0,
      translateY: 0,
      tapX: 40,
      tapY: -10,
      frameWidth: frame.width,
      frameHeight: frame.height,
    });
    expect(zoomed.scale).toBe(2.5);
    expect(zoomed.translateX).toBeCloseTo(-60);
    expect(zoomed.translateY).toBeCloseTo(15);
    expect(Math.abs(zoomed.translateX)).toBeLessThanOrEqual(photoPanLimit(frame.width, 2.5) + 0.001);
    expect(Math.abs(zoomed.translateY)).toBeLessThanOrEqual(photoPanLimit(frame.height, 2.5) + 0.001);

    expect(
      doubleTapPhotoZoom({
        scale: 2.5,
        translateX: zoomed.translateX,
        translateY: zoomed.translateY,
        tapX: 0,
        tapY: 0,
        frameWidth: frame.width,
        frameHeight: frame.height,
      }),
    ).toEqual(resetPhotoZoom());
    expect(resetPhotoZoom()).toEqual({ scale: 1, translateX: 0, translateY: 0 });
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
    expect(gallery).toContain("originScale.value * event.scale");
    expect(gallery).toContain("manualActivation(true)");
    const pinchBegin = gallery.slice(gallery.indexOf("const pinch = Gesture.Pinch()"), gallery.indexOf("const pan = Gesture.Pan()"));
    expect(pinchBegin).toContain('pinchPointerDecision(event.numberOfTouches, pinchLive.value) === "activate"');
    expect(pinchBegin).toContain('pinchPointerDecision(event.numberOfTouches, pinchLive.value) === "fail"');
    expect(pinchBegin.slice(pinchBegin.indexOf(".onBegin("), pinchBegin.indexOf(".onStart("))).not.toContain("setPinching");
    expect(pinchBegin).toContain("if (event.numberOfPointers < 2)");
    expect(gallery).toContain("disallowInterruption={false}");
    expect(gallery).toContain("numberOfTaps(2)");
    expect(gallery).toContain("maxDelay(PHOTO_DOUBLE_TAP_MAX_DELAY)");
    expect(gallery).toContain("maxDistance(PHOTO_DOUBLE_TAP_MAX_DISTANCE)");
    expect(gallery).toContain("commitPinchPointers");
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
    const pageTo = gallery.slice(gallery.indexOf("function pageTo"), gallery.indexOf("function onViewerEnd"));
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeGreaterThanOrEqual(0);
    expect(pageTo.indexOf("assignZoom(moved.zoom, motion.zoomAnimated)")).toBeLessThan(pageTo.indexOf("onIndexChange"));
    expect(gallery).toContain("swipeMayChangePhoto");
    expect(gallery).toContain("scrollEnabled={paging && !pinching}");
    expect(gallery).not.toContain("|| !paging");
    expect(gallery).toContain("applyFocalZoom");
    expect(gallery).toContain("doubleTapPhotoZoom");
    expect(gallery).toContain("panPhoto");
    expect(gallery).toContain("resetPhotoZoom");
    expect(gallery).toContain("useReducedMotion");
    expect(gallery).toContain("withSpring");
    expect(gallery).toContain("PHOTO_ZOOM_SPRING");
    expect(gallery).toContain("photoPagingLocked");
  });
});
