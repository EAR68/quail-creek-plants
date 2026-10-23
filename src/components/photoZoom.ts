import { viewerCanPage } from "@/components/photoViewer";

/** Fitted photo. Pinching cannot shrink past this. */
export const PHOTO_ZOOM_MIN = 1;

/** Largest pinch, double-tap, or button zoom. */
export const PHOTO_ZOOM_MAX = 4;

/** Double-tap lands here when the photo is fitted. */
export const PHOTO_ZOOM_DOUBLE = 2.5;

/** A second tap this long after the first still counts. */
export const PHOTO_DOUBLE_TAP_MAX_DELAY = 400;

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

/** A pinch that ends almost fitted snaps back so paging can work again. */
export function releasePhotoZoom(state: PhotoZoom, frame: ZoomFrame): PhotoZoom {
  "worklet";
  if (viewerCanPage(state.scale)) return resetPhotoZoom();
  const scale = clampPhotoScale(state.scale);
  const pan = clampPhotoPan(state.translateX, state.translateY, scale, frame.width, frame.height);
  return { scale, translateX: pan.translateX, translateY: pan.translateY };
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
