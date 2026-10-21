/** A finger move under this many dp is a tap. A larger move is a swipe. */
export const PHOTO_TAP_SLOP_DP = 10;

export function touchPoint(nativeEvent: {
  pageX?: number;
  pageY?: number;
  changedTouches?: Array<{ pageX?: number; pageY?: number }>;
  touches?: Array<{ pageX?: number; pageY?: number }>;
}): { x: number; y: number } {
  const touch = nativeEvent.changedTouches?.[0] ?? nativeEvent.touches?.[0];
  return {
    x: touch?.pageX ?? nativeEvent.pageX ?? 0,
    y: touch?.pageY ?? nativeEvent.pageY ?? 0,
  };
}

export function photoOpenLabel(plantName: string, index: number, count: number): string {
  const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
  return `${plantName} photo ${place} of ${count}, opens full size`;
}

/** A swipe that ends on the photo is not a tap, even when the finger barely lifts. */
export function shouldOpenPhotoOnRelease(
  gesture: { dx: number; dy: number; scrollDx?: number },
  slop = PHOTO_TAP_SLOP_DP,
): boolean {
  if (Math.abs(gesture.scrollDx ?? 0) >= slop) return false;
  return Math.hypot(gesture.dx, gesture.dy) < slop;
}

export function viewerCounterLabel(index: number, count: number): string {
  const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
  return `${place} of ${count}`;
}

export function viewerAnnouncement(index: number, count: number): string {
  return `Photo ${viewerCounterLabel(index, count)}`;
}

export function viewerShowsStepButtons(count: number): boolean {
  return count > 1;
}

export function viewerScrollAnimated(reduceMotion: boolean): boolean {
  return !reduceMotion;
}

/** Paging stays off while the photo is pinched or zoomed in. */
export function viewerCanPage(scale: number): boolean {
  return scale <= 1.05;
}
