/**
 * Photo 1 when the plant changed. Otherwise the same index, never past the last photo.
 * A carried index that is past the new plant's photos would leave a blank page.
 */
export function photoIndexForPlant(plantChanged: boolean, index: number, count: number): number {
  if (plantChanged || count <= 0) return 0;
  const next = Number.isFinite(index) ? Math.trunc(index) : 0;
  return Math.min(count - 1, Math.max(0, next));
}

/** Which photo the counter should show. A locked target ignores stray scroll offsets. */
export function photoIndexFromScroll(offset: number, width: number, count: number): number {
  if (width <= 0 || count <= 0) return 0;
  const next = Math.round(offset / width);
  return Math.min(count - 1, Math.max(0, next));
}

/**
 * Stay on the current page until the offset is clearly past the midpoint.
 * A bounce around the half-page line no longer flips the caption back.
 */
export const VIEWER_CAPTION_HYSTERESIS = 0.08;

/** Drag-end may publish only when a glide never starts. Momentum begin cancels this. */
export const VIEWER_CAPTION_DRAG_FALLBACK_MS = 48;

export function viewerCaptionIndex(current: number, offset: number, width: number, count: number): number {
  if (!(width > 0) || !(count > 0)) return 0;
  const clamped = Math.min(count - 1, Math.max(0, current));
  const raw = offset / width;
  let next = clamped;
  if (raw >= clamped + 0.5 + VIEWER_CAPTION_HYSTERESIS) {
    next = Math.ceil(raw - VIEWER_CAPTION_HYSTERESIS);
  } else if (raw <= clamped - 0.5 - VIEWER_CAPTION_HYSTERESIS) {
    next = Math.floor(raw + VIEWER_CAPTION_HYSTERESIS);
  }
  return Math.min(count - 1, Math.max(0, next));
}

export type ViewerCaptionSample = {
  source: "drag-end" | "momentum-end" | "touch-end" | "step";
  offset: number;
  index?: number;
};

/** True when the caption shows a page, leaves it, and comes back during one gesture. */
export function captionReverts(frames: readonly number[]): boolean {
  const seen = new Set<number>();
  if (frames.length === 0) return false;
  seen.add(frames[0]);
  for (let i = 1; i < frames.length; i += 1) {
    if (frames[i] === frames[i - 1]) continue;
    if (seen.has(frames[i])) return true;
    seen.add(frames[i]);
  }
  return false;
}

/**
 * f831053 publishes drag-end, touch-end, and momentum-end with Math.round.
 * Those three disagree around the half-page line, so the caption reverts.
 * The single source publishes the settled momentum page, with hysteresis.
 * A drag-end publishes only when no momentum sample follows. Touch-end does not.
 * Previous and Next publish their index immediately, and the settle that lands
 * on that same page does not publish again.
 */
export function viewerCaptionFrames(
  samples: readonly ViewerCaptionSample[],
  width: number,
  count: number,
  policy: "f831053" | "single" = "single",
): number[] {
  let current = 0;
  const frames = [0];
  let pendingDrag: number | null = null;
  const push = (next: number) => {
    if (!(count > 0)) return;
    const safe = Math.min(count - 1, Math.max(0, next));
    if (safe === current) return;
    current = safe;
    frames.push(current);
  };
  for (const sample of samples) {
    if (policy === "f831053") {
      push(sample.source === "step" ? (sample.index ?? current) : photoIndexFromScroll(sample.offset, width, count));
      continue;
    }
    if (sample.source === "touch-end") continue;
    if (sample.source === "step") {
      pendingDrag = null;
      push(sample.index ?? current);
      continue;
    }
    if (sample.source === "drag-end") {
      pendingDrag = sample.offset;
      continue;
    }
    pendingDrag = null;
    push(viewerCaptionIndex(current, sample.offset, width, count));
  }
  if (policy === "single" && pendingDrag !== null) {
    push(viewerCaptionIndex(current, pendingDrag, width, count));
  }
  return frames;
}

/**
 * Scroll-end after Previous or Next.
 * The button already named the page. An offset still on the old page must not
 * publish that page again, and an offset that is already this page is a no-op.
 */
export function viewerSettledIndex(
  current: number,
  offset: number,
  width: number,
  count: number,
  buttonTarget: number | null,
): { index: number; buttonTarget: number | null; publish: boolean } {
  const next = viewerCaptionIndex(current, offset, width, count);
  if (next === current) {
    return { index: current, buttonTarget: buttonTarget === current ? null : buttonTarget, publish: false };
  }
  if (buttonTarget !== null && next !== buttonTarget) {
    return { index: current, buttonTarget, publish: false };
  }
  return { index: next, buttonTarget: null, publish: true };
}

export function acceptPhotoIndex(current: number, proposed: number, locked: number | null): number {
  if (locked !== null && proposed !== locked) return current;
  return proposed;
}
