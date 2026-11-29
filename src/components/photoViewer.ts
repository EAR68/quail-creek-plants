import { theme } from "@/theme/theme";

/** A finger move under this many dp is a tap. A larger move is a swipe. */
export const PHOTO_TAP_SLOP_DP = 10;

export const VIEWER_STEP_BORDER = 2;
export const VIEWER_STEP_RADIUS = 12;
export const VIEWER_STEP_MIN = 56;
export const ZOOM_DISABLED_HINT = "Not available";

const LABEL_UNIT = 0.5;
const ZOOM_PAD = 20;
const ZOOM_BORDER = 2;

function labelPixels(text: string, fontSize: number): number {
  return Math.ceil(text.length * Math.max(1, fontSize) * LABEL_UNIT);
}

function inkAt(alpha: number): string {
  const hex = theme.colors.ink.slice(1);
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function touchPoint(nativeEvent: {
  pageX?: number;
  pageY?: number;
  changedTouches?: { pageX?: number; pageY?: number }[];
  touches?: { pageX?: number; pageY?: number }[];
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

export function photoPagerLabel(index: number, count: number): string {
  const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
  return `Photo ${place} of ${count}`;
}

/** At 1.5x the photo counter sits on its own line above Previous and Next. */
export function photoPagerLayout(fontScale = 1): { counterAbove: boolean } {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  return { counterAbove: scale >= 1.5 };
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
  "worklet";
  return scale <= 1.05;
}

export type ViewerBarLayout = {
  counterAbove: boolean;
  stacked: boolean;
  buttonWidth: number;
  labelWidth: number;
};

/** Previous and Next share the ink bar. At 1.5x the counter sits on its own line. */
export function viewerBarLayout(viewportWidth: number, fontScale = 1): ViewerBarLayout {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  const inner = Math.max(48, Math.round(viewportWidth) - theme.space.sm * 2);
  const gap = theme.space.sm;
  const labelWidth =
    labelPixels("Previous", theme.fontSize.bodyLarge * scale) + VIEWER_STEP_BORDER * 2 + theme.space.sm * 2;
  const side = Math.floor((inner - gap) / 2);
  const stacked = labelWidth > side;
  return {
    counterAbove: scale >= 1.5,
    stacked,
    buttonWidth: stacked ? inner : side,
    labelWidth,
  };
}

export type ZoomArrangement = "row" | "pair" | "stack";

function zoomBox(label: string, fontSize: number): number {
  return labelPixels(label, fontSize) + ZOOM_PAD * 2 + ZOOM_BORDER * 2;
}

/** One row below 1.5x. Above that, Zoom in and Zoom out share a row unless a word would not fit. */
export function zoomArrangement(viewportWidth: number, fontScale = 1): ZoomArrangement {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  const inner = Math.max(48, Math.round(viewportWidth) - ZOOM_PAD * 2);
  const gap = theme.space.sm;
  const font = theme.fontSize.bodyLarge * scale;
  const zoomIn = zoomBox("Zoom in", font);
  const zoomOut = zoomBox("Zoom out", font);
  const fit = zoomBox("Fit", font);
  const half = Math.floor((inner - gap) / 2);
  const pairFits = zoomIn <= half && zoomOut <= half;
  if (scale >= 1.5) return pairFits ? "pair" : "stack";
  if (zoomIn + gap + zoomOut + gap + fit <= inner) return "row";
  return pairFits ? "pair" : "stack";
}

export function zoomLabelFits(
  viewportWidth: number,
  fontScale: number,
  label: "Zoom in" | "Zoom out" | "Fit",
): boolean {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  const inner = Math.max(48, Math.round(viewportWidth) - ZOOM_PAD * 2);
  const gap = theme.space.sm;
  const needed = zoomBox(label, theme.fontSize.bodyLarge * scale);
  const arrangement = zoomArrangement(viewportWidth, fontScale);
  if (arrangement === "row") return zoomInRowFits(viewportWidth, fontScale);
  const slot = arrangement === "stack" || label === "Fit" ? inner : Math.floor((inner - gap) / 2);
  return needed <= slot;
}

function zoomInRowFits(viewportWidth: number, fontScale: number): boolean {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  const inner = Math.max(48, Math.round(viewportWidth) - ZOOM_PAD * 2);
  const gap = theme.space.sm;
  const font = theme.fontSize.bodyLarge * scale;
  return zoomBox("Zoom in", font) + gap + zoomBox("Zoom out", font) + gap + zoomBox("Fit", font) <= inner;
}

export function zoomLabelColor(disabled: boolean): string {
  return disabled ? inkAt(0.6) : theme.colors.saguaro;
}
