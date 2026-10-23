import { viewerCanPage, viewerScrollAnimated } from "@/components/photoViewer";

/** Fitted photo. Pinching cannot shrink past this. */
export const PHOTO_ZOOM_MIN = 1;

/** Largest pinch, double-tap, or button zoom. */
export const PHOTO_ZOOM_MAX = 4;

/** Double-tap lands here when the photo is fitted. */
export const PHOTO_ZOOM_DOUBLE = 2.5;

/** A second tap this long after the first still counts. */
export const PHOTO_DOUBLE_TAP_MAX_DELAY = 500;

/** How far the second tap may drift and still count. */
export const PHOTO_DOUBLE_TAP_MAX_DISTANCE = 48;

/**
 * Phone-test log. On for this build so a release APK still prints the gesture trace.
 * Set this to false to hide the overlay.
 */
export const PHOTO_GESTURE_DEBUG = true;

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

/** A fitted photo zooms to 2.5x under the tap. Any larger photo returns to 1x. */
export function doubleTapPhotoZoom(input: {
  scale: number;
  translateX: number;
  translateY: number;
  tapX: number;
  tapY: number;
  frameWidth: number;
  frameHeight: number;
}): PhotoZoom {
  "worklet";
  if (!viewerCanPage(input.scale)) return resetPhotoZoom();
  return applyFocalZoom({
    startScale: PHOTO_ZOOM_MIN,
    startTranslateX: 0,
    startTranslateY: 0,
    nextScale: PHOTO_ZOOM_DOUBLE,
    startFocalX: input.tapX,
    startFocalY: input.tapY,
    focalX: input.tapX,
    focalY: input.tapY,
    frameWidth: input.frameWidth,
    frameHeight: input.frameHeight,
  });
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

/**
 * The modal has its own root view. The double tap is exclusive with a single tap
 * and simultaneous with pinch and pan. The pager's own native handler waits for the double tap.
 */
export function viewerGestureWiring(): {
  rootInsideModal: true;
  exclusive: ["doubleTap", "singleTap"];
  simultaneous: ["pinch", "pan", "taps"];
  pagerWaitsFor: "doubleTap";
} {
  return {
    rootInsideModal: true,
    exclusive: ["doubleTap", "singleTap"],
    simultaneous: ["pinch", "pan", "taps"],
    pagerWaitsFor: "doubleTap",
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
}): string {
  const frozen = event.frozen ? " frozen" : "";
  return `${event.gesture} ${event.state} pointers ${event.pointers} focal ${event.focalX.toFixed(1)},${event.focalY.toFixed(1)} scale ${event.scale.toFixed(2)} translate ${event.translateX.toFixed(1)},${event.translateY.toFixed(1)}${frozen}`;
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
