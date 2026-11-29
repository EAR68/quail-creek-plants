import { viewerCanPage, viewerScrollAnimated } from "@/components/photoViewer";

/** Fitted photo. Pinching cannot shrink past this. */
export const PHOTO_ZOOM_MIN = 1;

/**
 * Android's pinch scale starts at 0 and the first positive sample can be a
 * tiny glitch, not the distance between the fingers. Anything below this on
 * the first sample after onStart is ignored. A finger that returns mid-pinch
 * still reports the cumulative scale from gesture start, so that re-anchor
 * is not dropped. A real pinch-in still starts near 1.
 */
export const PINCH_FIRST_SAMPLE_MIN = 0.5;

/** Largest pinch, double-tap, or button zoom. */
export const PHOTO_ZOOM_MAX = 4;

/** Always-on logcat line for a double tap. The scale keeps the scale= prefix. */
export function doubleTapGestureLine(step: number, scale: number): string {
  "worklet";
  return `QC.Gesture doubletap step=${step} scale=${scale}`;
}

export type DoubleTapDirection = "up" | "down";

/** Always-on logcat line for a pinch. The scale is the zoom it lands on. */
export function pinchGestureLine(scale: number): string {
  "worklet";
  return `QC.Gesture pinch scale=${scale}`;
}

/** A second tap this long after the first still counts. */
export const PHOTO_DOUBLE_TAP_MAX_DELAY = 500;

/** How far the second tap may drift and still count. */
export const PHOTO_DOUBLE_TAP_MAX_DISTANCE = 48;

/** How far a zoomed one-finger drag must move before it pans. */
export const PHOTO_PAN_ACTIVE_OFFSET = 24;

/**
 * On-screen gesture panel.
 * Off unless EXPO_PUBLIC_PHOTO_GESTURE_DEBUG is "1" or "true".
 * QC.Gesture logcat lines for pinch and double tap stay on either way.
 */
export function photoGestureDebugEnabled(
  flag: string | undefined = process.env.EXPO_PUBLIC_PHOTO_GESTURE_DEBUG,
): boolean {
  return flag === "1" || flag === "true";
}

export const PHOTO_GESTURE_DEBUG = photoGestureDebugEnabled();

/** View point as an offset from the center of the visible photo. */
export function focalFromCenter(
  x: number,
  y: number,
  frameWidth: number,
  frameHeight: number,
): { x: number; y: number } {
  "worklet";
  return { x: x - frameWidth / 2, y: y - frameHeight / 2 };
}

/**
 * Springs ease a button or double-tap zoom.
 * overshootClamping keeps the photo from sliding past the frame.
 */
export const PHOTO_ZOOM_SPRING = {
  damping: 22,
  stiffness: 180,
  mass: 0.7,
  overshootClamping: true,
};

/** A photo that is not the current page. A live zoom must not stick to it. */
export const PHOTO_FITTED_STYLE = {
  transform: [{ translateX: 0 }, { translateY: 0 }, { scale: PHOTO_ZOOM_MIN }],
};

export type PhotoZoom = {
  scale: number;
  translateX: number;
  translateY: number;
};

export type ZoomFrame = {
  width: number;
  height: number;
};

export function clampPhotoScale(scale: number): number {
  "worklet";
  if (!Number.isFinite(scale)) return PHOTO_ZOOM_MIN;
  return Math.min(PHOTO_ZOOM_MAX, Math.max(PHOTO_ZOOM_MIN, scale));
}

/** How far the photo may slide, in points, before the frame would show empty space. */
export function photoPanLimit(frame: number, scale: number): number {
  "worklet";
  if (!(frame > 0)) return 0;
  const fitted = clampPhotoScale(scale);
  return Math.max(0, (frame * fitted - frame) / 2);
}

export function clampPhotoPan(
  translateX: number,
  translateY: number,
  scale: number,
  frameWidth: number,
  frameHeight: number,
): { translateX: number; translateY: number } {
  "worklet";
  const maxX = photoPanLimit(frameWidth, scale);
  const maxY = photoPanLimit(frameHeight, scale);
  const x = Math.min(maxX, Math.max(-maxX, translateX));
  const y = Math.min(maxY, Math.max(-maxY, translateY));
  return {
    translateX: x === 0 ? 0 : x,
    translateY: y === 0 ? 0 : y,
  };
}

/**
 * Scale around the pinch.
 * Focal points are offsets from the center of the frame.
 * The start focal and the current focal let the fingers slide while pinching
 * without compounding each frame.
 */
export function applyFocalZoom(input: {
  startScale: number;
  startTranslateX: number;
  startTranslateY: number;
  nextScale: number;
  startFocalX: number;
  startFocalY: number;
  focalX: number;
  focalY: number;
  frameWidth: number;
  frameHeight: number;
}): PhotoZoom {
  "worklet";
  const scale = clampPhotoScale(input.nextScale);
  const startScale = clampPhotoScale(input.startScale);
  const ratio = scale / startScale;
  const translateX = input.focalX - (input.startFocalX - input.startTranslateX) * ratio;
  const translateY = input.focalY - (input.startFocalY - input.startTranslateY) * ratio;
  const pan = clampPhotoPan(translateX, translateY, scale, input.frameWidth, input.frameHeight);
  return { scale, translateX: pan.translateX, translateY: pan.translateY };
}

export function resetPhotoZoom(): PhotoZoom {
  "worklet";
  return { scale: PHOTO_ZOOM_MIN, translateX: 0, translateY: 0 };
}

/** One-finger drag while zoomed. The scale stays put and the edges stay covered. */
export function panPhoto(input: {
  startTranslateX: number;
  startTranslateY: number;
  translationX: number;
  translationY: number;
  scale: number;
  frameWidth: number;
  frameHeight: number;
}): PhotoZoom {
  "worklet";
  const scale = clampPhotoScale(input.scale);
  const pan = clampPhotoPan(
    input.startTranslateX + input.translationX,
    input.startTranslateY + input.translationY,
    scale,
    input.frameWidth,
    input.frameHeight,
  );
  return { scale, translateX: pan.translateX, translateY: pan.translateY };
}

/** A scale this close to a step is already on that step. */
const DOUBLE_TAP_STEP_EPSILON = 0.001;

/** Top of the double-tap cycle. Never above 4x, and never above maxScale. */
export function doubleTapTopScale(maxScale: number = PHOTO_ZOOM_MAX): number {
  "worklet";
  const cap = clampPhotoScale(maxScale);
  return Math.min(4, cap);
}

function doubleTapLadder(maxScale: number): number[] {
  "worklet";
  const top = doubleTapTopScale(maxScale);
  const mid = Math.min(2, top);
  const scales = [PHOTO_ZOOM_MIN, mid, top];
  const unique: number[] = [];
  for (const scale of scales) {
    if (!unique.some((item) => Math.abs(item - scale) <= DOUBLE_TAP_STEP_EPSILON)) unique.push(scale);
  }
  return unique;
}

function doubleTapStepNumber(target: number, move: DoubleTapDirection, mid: number, top: number): number {
  "worklet";
  if (target <= PHOTO_ZOOM_MIN + DOUBLE_TAP_STEP_EPSILON) return 4;
  if (top > mid + DOUBLE_TAP_STEP_EPSILON && target >= top - DOUBLE_TAP_STEP_EPSILON) return 2;
  if (move === "up") return 1;
  return 3;
}

/**
 * Next stop in 1x → 2x → 4x → 2x → 1x.
 * Going up, and not already at the top, picks the nearest step above.
 * Otherwise it picks the nearest step below. A pinch does not skip a step.
 */
export function nextDoubleTapTarget(
  scale: number,
  direction: DoubleTapDirection,
  maxScale: number = PHOTO_ZOOM_MAX,
): { step: number; scale: number; direction: DoubleTapDirection } {
  "worklet";
  const top = doubleTapTopScale(maxScale);
  const mid = Math.min(2, top);
  const current = clampPhotoScale(scale);
  const atTop = current >= top - DOUBLE_TAP_STEP_EPSILON;
  const atBottom = current <= PHOTO_ZOOM_MIN + DOUBLE_TAP_STEP_EPSILON;
  let move: DoubleTapDirection = direction === "up" && !atTop ? "up" : "down";
  if (move === "down" && atBottom) move = "up";

  const ladder = doubleTapLadder(maxScale);
  let target = move === "up" ? top : PHOTO_ZOOM_MIN;
  if (move === "up") {
    for (const stepScale of ladder) {
      if (stepScale > current + DOUBLE_TAP_STEP_EPSILON) {
        target = stepScale;
        break;
      }
    }
  } else {
    for (let index = ladder.length - 1; index >= 0; index -= 1) {
      const stepScale = ladder[index];
      if (stepScale < current - DOUBLE_TAP_STEP_EPSILON) {
        target = stepScale;
        break;
      }
    }
  }

  let nextDirection: DoubleTapDirection = move;
  if (target >= top - DOUBLE_TAP_STEP_EPSILON) nextDirection = "down";
  else if (target <= PHOTO_ZOOM_MIN + DOUBLE_TAP_STEP_EPSILON) nextDirection = "up";
  return { step: doubleTapStepNumber(target, move, mid, top), scale: target, direction: nextDirection };
}

/**
 * Double tap walks 1x → 2x → 4x → 2x → 1x and repeats.
 * The top step is maxScale when that is below 4x.
 * The photo scales around the tap. A pinch keeps the current direction.
 */
export function doubleTapPhotoZoom(input: {
  scale: number;
  translateX: number;
  translateY: number;
  tapX: number;
  tapY: number;
  frameWidth: number;
  frameHeight: number;
  direction?: DoubleTapDirection;
  maxScale?: number;
}): PhotoZoom & { step: number; direction: DoubleTapDirection } {
  "worklet";
  const landed = nextDoubleTapTarget(input.scale, input.direction ?? "up", input.maxScale ?? PHOTO_ZOOM_MAX);
  if (landed.scale <= PHOTO_ZOOM_MIN + DOUBLE_TAP_STEP_EPSILON) {
    return { ...resetPhotoZoom(), step: landed.step, direction: landed.direction };
  }
  const zoom = applyFocalZoom({
    startScale: input.scale,
    startTranslateX: input.translateX,
    startTranslateY: input.translateY,
    nextScale: landed.scale,
    startFocalX: input.tapX,
    startFocalY: input.tapY,
    focalX: input.tapX,
    focalY: input.tapY,
    frameWidth: input.frameWidth,
    frameHeight: input.frameHeight,
  });
  return { ...zoom, step: landed.step, direction: landed.direction };
}

/** True while a swipe must not change photos. */
export function photoPagingLocked(scale: number): boolean {
  "worklet";
  return !viewerCanPage(scale);
}

/** Fit and Zoom out follow the same 1.05x line as the pinch snap. */
export function photoFitControlsEnabled(scale: number): boolean {
  "worklet";
  return photoPagingLocked(scale);
}

/**
 * Finger-up keeps the live scale and the focal shift above 1.05x.
 * At 1.05x or below the photo snaps back to fitted.
 * A value past the frame or past 4x moves only back to that limit.
 */
export function releasePhotoZoom(state: PhotoZoom, frame: ZoomFrame): PhotoZoom {
  "worklet";
  if (!photoFitControlsEnabled(state.scale)) return resetPhotoZoom();
  const scale = clampPhotoScale(state.scale);
  const pan = clampPhotoPan(state.translateX, state.translateY, scale, frame.width, frame.height);
  return { scale, translateX: pan.translateX, translateY: pan.translateY };
}

/**
 * RNGH 2.32 PinchGestureHandler on Android sets numberOfPointers to pointerCount - 1
 * on ACTION_POINTER_UP, and ScaleGestureDetector moves the focal point onto the
 * remaining finger before onEnd. Keep the last sample that still had two pointers.
 */
export function commitPinchPointers(
  saved: PhotoZoom | null,
  sample: PhotoZoom & { numberOfPointers: number },
): PhotoZoom | null {
  "worklet";
  if (sample.numberOfPointers >= 2) {
    return { scale: sample.scale, translateX: sample.translateX, translateY: sample.translateY };
  }
  return saved;
}

/** Pan translation measured from the moment the leftover finger is adopted. */
export function panDeltaAfterLift(
  translationX: number,
  translationY: number,
  originX: number,
  originY: number,
): { translationX: number; translationY: number } {
  "worklet";
  return { translationX: translationX - originX, translationY: translationY - originY };
}

/** The pinch origin, the last two-finger sample, and the frozen sample from that pinch. */
export type PinchTrack = {
  originScale: number;
  originTranslateX: number;
  originTranslateY: number;
  originFocalX: number;
  originFocalY: number;
  originEventScale: number;
  savedScale: number;
  savedTranslateX: number;
  savedTranslateY: number;
  anchored: boolean;
  lastPointers: number;
};

/**
 * A second finger returning after a one-finger gap is a new pinch span.
 * Rebase onto the photo as it is now so the pan in between is kept.
 */
export function shouldRebasePinch(previousPointers: number, pointers: number): boolean {
  "worklet";
  return pointers >= 2 && previousPointers < 2;
}

/** Scale since the last rebase. A non-positive event scale keeps the current size. */
export function pinchScaleRatio(eventScale: number, originEventScale: number): number {
  "worklet";
  if (!(eventScale > 0) || !(originEventScale > 0)) return 1;
  return eventScale / originEventScale;
}

/** Copy the zoom on screen into the pinch base, the last sample, and the frozen sample. */
export function seedPinchTrack(current: PhotoZoom, focalX: number, focalY: number, pointers: number): PinchTrack {
  "worklet";
  return {
    originScale: current.scale,
    originTranslateX: current.translateX,
    originTranslateY: current.translateY,
    originFocalX: focalX,
    originFocalY: focalY,
    originEventScale: 1,
    savedScale: current.scale,
    savedTranslateX: current.translateX,
    savedTranslateY: current.translateY,
    anchored: false,
    lastPointers: pointers,
  };
}

/**
 * One pinch sample.
 * A scale that is not positive is the native handler's 0 default, not a pinch.
 * The first sample of a new pinch must not shrink a zoom that is already on screen.
 */
export function pinchTrackZoom(
  track: PinchTrack,
  sample: { pointers: number; eventScale: number; focalX: number; focalY: number },
  frame: ZoomFrame,
): { track: PinchTrack; zoom: PhotoZoom; commit: boolean } {
  "worklet";
  const held: PhotoZoom = {
    scale: track.savedScale,
    translateX: track.savedTranslateX,
    translateY: track.savedTranslateY,
  };
  if (sample.pointers < 2 || !(sample.eventScale > 0)) {
    return { track: { ...track, lastPointers: sample.pointers }, zoom: held, commit: false };
  }
  const fresh = !track.anchored;
  const rebasing = track.anchored && shouldRebasePinch(track.lastPointers, sample.pointers);
  // The first sample only sets the baseline. A near-zero sample must not
  // become that baseline: the next reading is about 1 and the ratio would
  // throw the fitted photo to the maximum zoom. A re-anchor keeps the
  // cumulative scale, which can already be below that floor.
  if (fresh && !(sample.eventScale >= PINCH_FIRST_SAMPLE_MIN)) {
    return { track: { ...track, lastPointers: sample.pointers }, zoom: held, commit: false };
  }
  const starting = fresh || rebasing;
  const originScale = starting ? held.scale : track.originScale;
  const originTranslateX = starting ? held.translateX : track.originTranslateX;
  const originTranslateY = starting ? held.translateY : track.originTranslateY;
  const originFocalX = starting ? sample.focalX : track.originFocalX;
  const originFocalY = starting ? sample.focalY : track.originFocalY;
  const originEventScale = starting ? sample.eventScale : track.originEventScale;
  const nextScale =
    originEventScale === 1 ? originScale * sample.eventScale : originScale * pinchScaleRatio(sample.eventScale, originEventScale);
  const applied = applyFocalZoom({
    startScale: originScale,
    startTranslateX: originTranslateX,
    startTranslateY: originTranslateY,
    nextScale,
    startFocalX: originFocalX,
    startFocalY: originFocalY,
    focalX: sample.focalX,
    focalY: sample.focalY,
    frameWidth: frame.width,
    frameHeight: frame.height,
  });
  if (starting && held.scale > PHOTO_ZOOM_MIN && applied.scale < held.scale && sample.eventScale <= 1) {
    return {
      track: {
        originScale: held.scale,
        originTranslateX: held.translateX,
        originTranslateY: held.translateY,
        originFocalX: sample.focalX,
        originFocalY: sample.focalY,
        originEventScale: sample.eventScale,
        savedScale: held.scale,
        savedTranslateX: held.translateX,
        savedTranslateY: held.translateY,
        anchored: true,
        lastPointers: sample.pointers,
      },
      zoom: held,
      commit: false,
    };
  }
  const kept = commitPinchPointers(held, { ...applied, numberOfPointers: sample.pointers });
  const zoom = kept ?? held;
  return {
    track: {
      originScale,
      originTranslateX,
      originTranslateY,
      originFocalX,
      originFocalY,
      originEventScale,
      savedScale: zoom.scale,
      savedTranslateX: zoom.translateX,
      savedTranslateY: zoom.translateY,
      anchored: kept != null,
      lastPointers: sample.pointers,
    },
    zoom,
    commit: kept != null,
  };
}

/** Finger-up keeps the last zoom. A fitted photo is a real reset, not the end of a pinch. */
export function finalizePinchTrack(track: PinchTrack): PhotoZoom {
  "worklet";
  return {
    scale: track.savedScale,
    translateX: track.savedTranslateX,
    translateY: track.savedTranslateY,
  };
}

export type RepeatPinchEvent = {
  action: "begin" | "activate" | "update" | "freeze" | "finalize";
  pointers: number;
  eventScale: number;
  focalX: number;
  focalY: number;
};

/** Pinch, lift both fingers, then pinch again. Begin and the one-pointer freeze stay where they were. */
export function repeatPinchZoom(start: PhotoZoom, events: readonly RepeatPinchEvent[], frame: ZoomFrame): PhotoZoom[] {
  let rendered = start;
  let track = seedPinchTrack(start, 0, 0, 0);
  const frames: PhotoZoom[] = [];
  for (const event of events) {
    if (event.action === "begin" || event.action === "activate") {
      track = seedPinchTrack(rendered, event.focalX, event.focalY, event.pointers);
      rendered = finalizePinchTrack(track);
    } else if (event.action === "finalize") {
      rendered = finalizePinchTrack(track);
    } else {
      const step = pinchTrackZoom(
        track,
        { pointers: event.pointers, eventScale: event.eventScale, focalX: event.focalX, focalY: event.focalY },
        frame,
      );
      track = step.track;
      if (step.commit) rendered = step.zoom;
    }
    frames.push({ scale: rendered.scale, translateX: rendered.translateX, translateY: rendered.translateY });
  }
  return frames;
}

/**
 * One pointer must not activate a pinch. An in-progress pinch freezes
 * instead, so the second finger can come back on the same attempt.
 * Failing that attempt on the first down would drop the second finger.
 */
export function pinchPointerDecision(touches: number, pinchActive: boolean): "activate" | "fail" | "freeze" {
  "worklet";
  if (touches >= 2) return "activate";
  if (pinchActive) return "freeze";
  return "fail";
}

/** A focal that is not a number becomes the center. NaN must not reach the transform. */
export function finitePinchFocal(value: number): number {
  "worklet";
  return Number.isFinite(value) ? value : 0;
}

/**
 * onBegin runs on the first finger, before the pinch exists.
 * Android reports that focal as 0 or NaN. Seeding from it is not the pinch.
 */
export function pinchGestureBegin(focalX: number, focalY: number, pointers: number): boolean {
  "worklet";
  return Number.isFinite(focalX) && Number.isFinite(focalY) && pointers >= 0;
}

/**
 * Second finger down. Activate and do not read the touch list.
 * The activating touch event can omit allTouches; indexing it throws on the UI thread.
 * onStart, which this activation runs before the first sample, seeds the zoom.
 */
export function pinchGestureTouchesDown(touches: number, pinchActive: boolean): boolean {
  "worklet";
  return pinchPointerDecision(touches, pinchActive) === "activate";
}

/** onStart. Copy the zoom on screen. This is the seed for the first pinch and a re-pinch. */
export function pinchGestureStart(
  zoom: PhotoZoom,
  focalX: number,
  focalY: number,
  pointers: number,
  frame: ZoomFrame,
): PinchTrack {
  "worklet";
  const focal = focalFromCenter(
    finitePinchFocal(focalX),
    finitePinchFocal(focalY),
    frame.width,
    frame.height,
  );
  return seedPinchTrack(zoom, focal.x, focal.y, pointers);
}

/** onUpdate. One pointer does not replace the track a pan may be writing. */
export function pinchGestureUpdate(
  track: PinchTrack,
  sample: { pointers: number; eventScale: number; focalX: number; focalY: number },
  frame: ZoomFrame,
): { track: PinchTrack; zoom: PhotoZoom; commit: boolean; writeTrack: boolean } {
  "worklet";
  const step = pinchTrackZoom(
    track,
    {
      pointers: sample.pointers,
      eventScale: sample.eventScale,
      focalX: finitePinchFocal(sample.focalX),
      focalY: finitePinchFocal(sample.focalY),
    },
    frame,
  );
  return {
    track: step.track,
    zoom: step.zoom,
    commit: step.commit,
    writeTrack: sample.pointers >= 2,
  };
}

/**
 * afb8542 begins the pinch on the first pointer and holds it until that
 * finger lifts, so the one-finger double tap never completes.
 */
export function singlePointerPinchClaim(
  events: { action: "down" | "up" | "pointer-down" | "pointer-up"; pointers: number }[],
  claim: "hold-until-lift" | "release",
): { pinch: "began" | "ended" | "failed" | "active" | "frozen"; tap: "blocked" | "open" } {
  let pinch: "began" | "ended" | "failed" | "active" | "frozen" = "failed";
  let tap: "blocked" | "open" = "open";
  let active = false;
  for (const event of events) {
    if (claim === "hold-until-lift") {
      if (event.pointers >= 2) {
        pinch = "active";
        active = true;
        continue;
      }
      if (event.action === "down") {
        pinch = "began";
        tap = "blocked";
      } else if (event.action === "up" && pinch === "began") {
        pinch = "ended";
        tap = "blocked";
      }
      continue;
    }
    const decision = pinchPointerDecision(event.pointers, active);
    if (decision === "activate") {
      pinch = "active";
      active = true;
      tap = "open";
    } else if (decision === "freeze") {
      pinch = "frozen";
    } else {
      pinch = "failed";
      tap = "open";
    }
  }
  return { pinch, tap };
}

/** The finger left after a pinch. A fresh one-finger pan still waits for its own threshold. */
export function leftoverPanDecision(input: {
  touches: number;
  previousTouches: number;
  zoomed: boolean;
  drag: number;
}): "activate" | "wait" | "ignore" {
  "worklet";
  if (input.touches > 1) return "ignore";
  if (!input.zoomed) return "ignore";
  if (input.previousTouches > 1) return "activate";
  if (input.drag >= PHOTO_PAN_ACTIVE_OFFSET) return "activate";
  return "wait";
}

/** Pinch, lift one finger, drag. afb8542 fails the pan when the second finger lands. */
export function panAfterPinchLift(
  events: { action: "pointer-down" | "pointer-up" | "move"; pointers: number; drag: number; zoomed: boolean }[],
  policy: "fail-second-pointer" | "follow-leftover" = "follow-leftover",
): { pan: "active" | "idle" | "failed"; translation: number } {
  let pan: "active" | "idle" | "failed" = "idle";
  let previous = 0;
  let translation = 0;
  for (const event of events) {
    if (policy === "fail-second-pointer" && event.pointers > 1) pan = "failed";
    if (pan !== "failed") {
      const decision = leftoverPanDecision({
        touches: event.pointers,
        previousTouches: previous,
        zoomed: event.zoomed,
        drag: event.drag,
      });
      if (decision === "activate") {
        if (pan !== "active") translation = 0;
        pan = "active";
      }
      if (pan === "active" && event.action === "move" && event.pointers === 1) translation = event.drag;
    }
    previous = event.pointers;
  }
  return { pan, translation };
}

export type PointerHandoffEvent = {
  action: "pinch" | "lift" | "move" | "retouch";
  pointers: number;
  eventScale: number;
  focalX: number;
  focalY: number;
  panX: number;
  panY: number;
  fingerX: number;
  fingerY: number;
};

/**
 * Pinch, lift one finger, drag, put the finger back.
 * aea55f5 leaves the pan baseline at the finger's screen position: onStart runs
 * before the handler reports one pointer, so it skips the reset. The returning
 * pinch then applies the original origin and wipes the pan.
 * The continuous handoff keeps the rendered scale and translation at the lift
 * and at the re-touch. stale-base-scale paints the pinch-begin scale (1x) onto
 * the pan, which is the jump Eric's second screenshot looked like.
 */
export function photoPointerHandoff(
  events: PointerHandoffEvent[],
  frame: ZoomFrame,
  policy: "aea55f5" | "continuous" | "stale-base-scale" = "continuous",
): PhotoZoom[] {
  let originScale = 1;
  let originTx = 0;
  let originTy = 0;
  let originFocalX = 0;
  let originFocalY = 0;
  let originEventScale = 1;
  let saved: PhotoZoom = resetPhotoZoom();
  let anchored = false;
  let lastPointers = 0;
  let panBaseX = Number.NaN;
  let panBaseY = Number.NaN;
  let panOriginX = 0;
  let panOriginY = 0;
  const fingerBaseX = events[0]?.fingerX ?? 0;
  const fingerBaseY = events[0]?.fingerY ?? 0;
  const frames: PhotoZoom[] = [];

  for (const event of events) {
    if (event.pointers >= 2) {
      const returning = anchored && shouldRebasePinch(lastPointers, event.pointers);
      if (policy === "continuous" && returning) {
        originScale = saved.scale;
        originTx = saved.translateX;
        originTy = saved.translateY;
        originFocalX = event.focalX;
        originFocalY = event.focalY;
        originEventScale = event.eventScale > 0 ? event.eventScale : 1;
      }
      const nextScale =
        policy === "continuous" && originEventScale !== 1
          ? originScale * pinchScaleRatio(event.eventScale, originEventScale)
          : originScale * event.eventScale;
      const next = applyFocalZoom({
        startScale: originScale,
        startTranslateX: originTx,
        startTranslateY: originTy,
        nextScale,
        startFocalX: originFocalX,
        startFocalY: originFocalY,
        focalX: event.focalX,
        focalY: event.focalY,
        frameWidth: frame.width,
        frameHeight: frame.height,
      });
      const kept = commitPinchPointers(saved, { ...next, numberOfPointers: event.pointers });
      if (kept) saved = kept;
      anchored = true;
    } else if (event.action === "lift" || event.action === "move") {
      const adopt = event.action === "lift" || Number.isNaN(panBaseX);
      if ((policy === "continuous" || policy === "stale-base-scale") && adopt) {
        panOriginX = saved.translateX;
        panOriginY = saved.translateY;
        panBaseX = event.panX;
        panBaseY = event.panY;
      } else if (policy === "aea55f5" && adopt) {
        panOriginX = originTx;
        panOriginY = originTy;
        panBaseX = fingerBaseX;
        panBaseY = fingerBaseY;
      }
      const delta = panDeltaAfterLift(event.panX, event.panY, panBaseX, panBaseY);
      // The pan keeps the frozen pinch scale. originScale is the size at pinch
      // begin, and writing it here snaps a 2.59x photo back to 1x.
      const panScale = policy === "stale-base-scale" ? originScale : saved.scale;
      saved = panPhoto({
        startTranslateX: panOriginX,
        startTranslateY: panOriginY,
        translationX: delta.translationX,
        translationY: delta.translationY,
        scale: panScale,
        frameWidth: frame.width,
        frameHeight: frame.height,
      });
    }
    lastPointers = event.pointers;
    frames.push(saved);
  }
  return frames;
}

export type ViewerPointerEvent = {
  action: "down" | "up" | "move" | "pointer-down" | "pointer-up";
  pointers: number;
  distance: number;
  zoomed: boolean;
};

/**
 * One finger down, up, down, up. Pan and pinch stay idle.
 * A second pointer is what used to be required, and it must not be.
 * A zoomed drag past the tap distance pans. At 1x that drag stays with the pager.
 */
export function singlePointerDoubleTap(events: ViewerPointerEvent[]): {
  tap: "recognized" | "waiting" | "failed";
  pan: "idle" | "active";
  pinch: "idle" | "active";
} {
  let taps = 0;
  let tap: "recognized" | "waiting" | "failed" = "waiting";
  let pan: "idle" | "active" = "idle";
  let pinch: "idle" | "active" = "idle";
  for (const event of events) {
    if (tap !== "recognized" && (event.pointers > 1 || event.distance > PHOTO_DOUBLE_TAP_MAX_DISTANCE)) {
      tap = "failed";
    }
    if (event.action === "up" && event.pointers === 1 && tap === "waiting" && event.distance <= PHOTO_DOUBLE_TAP_MAX_DISTANCE) {
      taps += 1;
      if (taps >= 2) tap = "recognized";
    }
    if (event.pointers >= 2 && tap === "failed") pinch = "active";
    else if (event.pointers < 2) pinch = "idle";
    if (
      (tap === "failed" || tap === "recognized") &&
      event.zoomed &&
      event.pointers === 1 &&
      event.action === "move" &&
      event.distance >= PHOTO_PAN_ACTIVE_OFFSET
    ) {
      pan = "active";
    } else if (!event.zoomed || event.pointers !== 1) {
      pan = "idle";
    }
  }
  return { tap, pan, pinch };
}

/**
 * The modal has its own root view. Pan and pinch wait for the double tap.
 * The pager runs alongside the tap so a one-finger swipe is not held for the tap timeout.
 */
export function viewerGestureWiring(): {
  rootInsideModal: true;
  exclusive: ["doubleTap", "singleTap"];
  simultaneous: ["pinch", "pan", "taps"];
  pagerSimultaneousWith: "doubleTap";
  panWaitsFor: "doubleTap";
  pinchWaitsFor: "doubleTap";
} {
  return {
    rootInsideModal: true,
    exclusive: ["doubleTap", "singleTap"],
    simultaneous: ["pinch", "pan", "taps"],
    pagerSimultaneousWith: "doubleTap",
    panWaitsFor: "doubleTap",
    pinchWaitsFor: "doubleTap",
  };
}

/** One line for the phone log and the on-screen gesture overlay. */
export function photoGestureDebugLine(event: {
  gesture: string;
  state: string;
  pointers: number;
  focalX: number;
  focalY: number;
  scale: number;
  translateX: number;
  translateY: number;
  frozen: boolean;
  baseScale?: number;
  baseTranslateX?: number;
  baseTranslateY?: number;
  appliedX?: number;
  appliedY?: number;
  renderedScale?: number;
  renderedX?: number;
  renderedY?: number;
}): string {
  const frozen = event.frozen ? " frozen" : "";
  const core = `${event.gesture} ${event.state} pointers ${event.pointers} focal ${event.focalX.toFixed(1)},${event.focalY.toFixed(1)} scale ${event.scale.toFixed(2)} translate ${event.translateX.toFixed(1)},${event.translateY.toFixed(1)}${frozen}`;
  if (event.renderedScale === undefined) return core;
  const baseScale = event.baseScale ?? event.scale;
  const baseX = event.baseTranslateX ?? event.translateX;
  const baseY = event.baseTranslateY ?? event.translateY;
  const appliedX = event.appliedX ?? 0;
  const appliedY = event.appliedY ?? 0;
  const renderedX = event.renderedX ?? event.translateX;
  const renderedY = event.renderedY ?? event.translateY;
  return `${core} base scale ${baseScale.toFixed(2)} translate ${baseX.toFixed(1)},${baseY.toFixed(1)} applied ${appliedX.toFixed(1)},${appliedY.toFixed(1)} rendered scale ${event.renderedScale.toFixed(2)} translate ${renderedX.toFixed(1)},${renderedY.toFixed(1)}`;
}

/** The overlay keeps the latest lines so one screenshot shows the lift and the pan. */
export function photoGestureDebugHistory(current: string, line: string, limit = 8): string {
  const lines = current === "gesture log" || current.length === 0 ? [] : current.split("\n");
  lines.push(line);
  return lines.slice(-limit).join("\n");
}

/** Animate a pinch ending only when it has to come back inside the frame. */
export function settlePhotoZoom(
  live: PhotoZoom,
  frame: ZoomFrame,
  reduceMotion: boolean,
): { zoom: PhotoZoom; animated: boolean } {
  "worklet";
  const zoom = releasePhotoZoom(live, frame);
  const changed =
    zoom.scale !== live.scale || zoom.translateX !== live.translateX || zoom.translateY !== live.translateY;
  return { zoom, animated: changed && !reduceMotion };
}

/**
 * Previous and Next reset the zoom immediately.
 * Reduce Motion changes the page scroll, not that reset.
 */
export function photoStepMotion(reduceMotion: boolean): { zoomAnimated: false; scrollAnimated: boolean } {
  return { zoomAnimated: false, scrollAnimated: viewerScrollAnimated(reduceMotion) };
}

/** Previous and Next always move one photo and show it fitted. A swipe does not. */
export function stepPhotoWhileZoomed(
  index: number,
  count: number,
  step: -1 | 1,
): { index: number; zoom: PhotoZoom } | null {
  "worklet";
  const next = index + step;
  if (!(count > 0) || next < 0 || next >= count) return null;
  return { index: next, zoom: resetPhotoZoom() };
}

/** A finger swipe may change photos only while the photo is fitted. */
export function swipeMayChangePhoto(scale: number): boolean {
  "worklet";
  return !photoPagingLocked(scale);
}

/** Zoom in and Zoom out move by a fixed step around the center of the frame. */
export function zoomByStep(state: PhotoZoom, delta: number, frame: ZoomFrame): PhotoZoom {
  "worklet";
  return applyFocalZoom({
    startScale: state.scale,
    startTranslateX: state.translateX,
    startTranslateY: state.translateY,
    nextScale: state.scale + delta,
    startFocalX: 0,
    startFocalY: 0,
    focalX: 0,
    focalY: 0,
    frameWidth: frame.width,
    frameHeight: frame.height,
  });
}

/** Spoken after a zoom button, for example "Zoomed to 200 percent". */
export function zoomLevelAnnouncement(scale: number): string {
  const percent = Math.round(clampPhotoScale(scale) * 100);
  return `Zoomed to ${percent} percent`;
}
