import { distanceMeters, type LatLon } from "@/data/distance";

export const LARGE_MOVE_METERS = 50;
export const SAVE_TIMEOUT_MS = 15_000;
export const CODE_SEND_TIMEOUT_MS = SAVE_TIMEOUT_MS;
export const CODE_SEND_SLOW = "This is taking longer than usual. If the email arrived, enter the code. If not, send a new one.";

export type CodeSendNotice = "slow" | "sent" | null;

/** settled undefined means the request is still open. null means it succeeded. */
export function codeSendView(input: { elapsedMs: number; settled: string | null | undefined }): {
  busy: boolean;
  notice: CodeSendNotice;
  error: string | null;
  codeStep: boolean;
} {
  if (input.settled === undefined && input.elapsedMs < CODE_SEND_TIMEOUT_MS) {
    return { busy: true, notice: null, error: null, codeStep: false };
  }
  if (input.settled === undefined) {
    return { busy: false, notice: "slow", error: null, codeStep: true };
  }
  if (input.settled) {
    return { busy: false, notice: null, error: input.settled, codeStep: input.elapsedMs >= CODE_SEND_TIMEOUT_MS };
  }
  return { busy: false, notice: "sent", error: null, codeStep: true };
}
export const UNDO_TOAST_MS = 10_000;
export const HOLD_REPEAT_MS = 400;
export const WEAK_GPS_METERS = 15;

export const LONG_PRESS_MS = 500;
export const LONG_PRESS_SLOP_DP = 10;
export const PIN_HIT_DP = 60;
export const HOLD_PIN_SCALE = 1.15;
export const HOLD_RING = "#1E5A85";
export const HOLD_HINT = "Tip: press and hold a pin to move it.";
export const HOLD_HINT_VISITS = 3;
export const HOLD_HINT_KEY = "quail-creek.field-check-hint-visits.v1";
export const RESEND_WAIT_MS = 30_000;
export const RESEND_READY = "You can send a new code now";
export const RESEND_DISABLED_FILL = "#EADBC2";
export const CODE_REJECTED = "That code didn't work. Check the email and try again.";
export const CODE_EXPIRED = "Code expired. Send a new one.";
/** GoTrue uses one error for a wrong code and an expired code. */
export const CODE_UNCLEAR = "That code didn't work or has expired. Check the email or send a new code.";

export const PIN_MOVE_HINT = "Double-tap to open. Actions available: move pin.";
export const PIN_MOVE_ACTION = { name: "move", label: "Move pin" } as const;
export const PIN_CONFIRM_ACTION = { name: "confirm", label: "Mark position confirmed" } as const;

export type ArrowDirection = "north" | "east" | "south" | "west";

const COMPASS: Record<"up" | "right" | "down" | "left", ArrowDirection> = {
  up: "north",
  right: "east",
  down: "south",
  left: "west",
};

export function needsLargeMoveConfirm(meters: number): boolean {
  return meters > LARGE_MOVE_METERS;
}

export function nudgeCoordinate(origin: LatLon, direction: ArrowDirection, meters: number): LatLon {
  const north = direction === "north" ? meters : direction === "south" ? -meters : 0;
  const east = direction === "east" ? meters : direction === "west" ? -meters : 0;
  const lat = origin.latitude + north / 111_320;
  const lon = origin.longitude + east / (111_320 * Math.cos((origin.latitude * Math.PI) / 180));
  return { latitude: lat, longitude: lon };
}

export function movedMeters(from: LatLon, to: LatLon): number {
  return distanceMeters(from, to);
}

export function arrowAccessibilityLabel(direction: ArrowDirection, stepMeters: number): string {
  return `Move pin ${direction} ${stepMeters} meters`;
}

export function arrowDirectionFor(control: "up" | "right" | "down" | "left"): ArrowDirection {
  return COMPASS[control];
}

export function stepAccessibilityLabel(stepMeters: number, selected: boolean): string {
  const base = `Step size ${stepMeters} meters`;
  return selected ? `${base}, selected` : base;
}

export function pinMoveAccessibility(name: string, spot: number): {
  accessibilityLabel: string;
  accessibilityHint: string;
  accessibilityActions: readonly [
    { name: "move"; label: "Move pin" },
    { name: "confirm"; label: "Mark position confirmed" },
  ];
} {
  return {
    accessibilityLabel: `${name}, spot ${spot}`,
    accessibilityHint: PIN_MOVE_HINT,
    accessibilityActions: [PIN_MOVE_ACTION, PIN_CONFIRM_ACTION],
  };
}

export function moveModeAnnouncement(plant: string, spot: number): string {
  return `Move mode for ${plant} spot ${spot}. Use the arrow buttons or pan the map. The pin stays in the center.`;
}

export function holdHintVisible(entriesSoFar: number): boolean {
  return entriesSoFar < HOLD_HINT_VISITS;
}

export function nextHoldHintCount(entriesSoFar: number): number {
  return entriesSoFar + 1;
}

export type LongPressPhase = "idle" | "holding" | "activated" | "cancelled";

export type LongPressState = {
  phase: LongPressPhase;
  x: number;
  y: number;
  startedAt: number;
  reduceMotion: boolean;
};

export type LongPressView = {
  tracking: boolean;
  progress: number;
  scale: number;
  showRing: boolean;
  activate: boolean;
  cancelledAsPan: boolean;
  dragOnRelease: false;
};

export function longPressStart(): LongPressState {
  return { phase: "idle", x: 0, y: 0, startedAt: 0, reduceMotion: false };
}

export function reduceLongPress(
  state: LongPressState,
  event:
    | { type: "down"; x: number; y: number; insidePin: boolean; fingers: number; fieldCheck: boolean; admin: boolean; reduceMotion: boolean; now: number }
    | { type: "move"; x: number; y: number; fingers: number; now: number }
    | { type: "up"; now: number }
    | { type: "tick"; now: number },
): { state: LongPressState; view: LongPressView } {
  const idle = longPressStart();
  const blank = blankView();
  if (event.type === "down") {
    if (!event.fieldCheck || !event.admin || !event.insidePin || event.fingers !== 1) {
      return { state: idle, view: blank };
    }
    const next: LongPressState = {
      phase: "holding",
      x: event.x,
      y: event.y,
      startedAt: event.now,
      reduceMotion: event.reduceMotion,
    };
    return { state: next, view: paintHold(next, event.now, false) };
  }
  if (state.phase !== "holding") return { state, view: blank };
  if (event.type === "move") {
    const slipped = Math.hypot(event.x - state.x, event.y - state.y) > LONG_PRESS_SLOP_DP;
    if (event.fingers >= 2 || slipped) {
      return { state: { ...state, phase: "cancelled" }, view: { ...blank, cancelledAsPan: true } };
    }
    return { state, view: paintHold(state, event.now, false) };
  }
  if (event.type === "tick" || event.type === "up") {
    if (event.now - state.startedAt >= LONG_PRESS_MS) {
      const next: LongPressState = { ...state, phase: "activated" };
      return { state: next, view: { ...paintHold(next, event.now, true), activate: true } };
    }
    if (event.type === "up") return { state: idle, view: blank };
    return { state, view: paintHold(state, event.now, false) };
  }
  return { state, view: blank };
}

function blankView(): LongPressView {
  return {
    tracking: false,
    progress: 0,
    scale: 1,
    showRing: false,
    activate: false,
    cancelledAsPan: false,
    dragOnRelease: false,
  };
}

function paintHold(state: LongPressState, now: number, done: boolean): LongPressView {
  const elapsed = Math.max(0, now - state.startedAt);
  const progress = done ? 1 : Math.min(1, elapsed / LONG_PRESS_MS);
  const scale = state.reduceMotion ? 1 : 1 + (HOLD_PIN_SCALE - 1) * progress;
  return {
    tracking: !done,
    progress,
    scale,
    showRing: progress > 0,
    activate: false,
    cancelledAsPan: false,
    dragOnRelease: false,
  };
}

export function resendButtonFace(enabled: boolean): {
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
  color: string;
} {
  if (!enabled) {
    return {
      backgroundColor: RESEND_DISABLED_FILL,
      borderColor: "#1F1A17",
      borderWidth: 1.5,
      color: "rgba(31,26,23,0.7)",
    };
  }
  return { backgroundColor: "#FFFFFF", borderColor: "#2F5D3A", borderWidth: 2, color: "#2F5D3A" };
}

/** Announce once, when the countdown reaches zero. Ticks stay silent. */
export function resendReadyAnnouncement(wasEnabled: boolean, enabled: boolean): string | null {
  if (!wasEnabled && enabled) return RESEND_READY;
  return null;
}

export function signedInAs(displayName: string | null | undefined): string {
  const name = displayName?.trim() ?? "";
  if (!name || name === "Team member") return "Signed in as team member";
  return `Signed in as ${name}`;
}

export function resendCodeLabel(sentAt: number, now: number): { enabled: boolean; label: string } {
  const left = sentAt + RESEND_WAIT_MS - now;
  if (left <= 0) return { enabled: true, label: "Send a new code" };
  const seconds = Math.ceil(left / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return { enabled: false, label: `Send a new code in ${minutes}:${String(rest).padStart(2, "0")}` };
}

/** A code is only expired once this long has passed since it was sent. */
export const CODE_WINDOW_MS = 10 * 60 * 1000;

/**
 * GoTrue reports otp_expired for a wrong code as well as a late one.
 * The expired sentence is used only after the local window has passed.
 */
export function verifyErrorCopy(message: string, elapsedMs?: number): string {
  const windowPassed = typeof elapsedMs === "number" && elapsedMs >= CODE_WINDOW_MS;
  if (windowPassed && /expired/i.test(message)) return CODE_EXPIRED;
  return CODE_UNCLEAR;
}

export function bigMoveCopy(plant: string, spot: number, meters: number): string {
  return `This moves ${plant} · Spot ${spot} about ${meters} m. That's farther than usual. Save anyway?`;
}

export function queuedSaveToast(spot: number): string {
  return `Spot ${spot} will save when you're online.`;
}

export function waitingRowCopy(online: boolean): string {
  return online ? "Waiting to save. Trying again…" : "Waiting to save (offline)";
}

export function lastCheckedLine(iso: string | null, name: string | null): string {
  if (!iso || !name) return "Not checked yet";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "Not checked yet";
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", month: "short" }).format(parsed);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", day: "numeric" }).format(parsed);
  return `Last checked ${month} ${day} by ${name}`;
}

export function saveTimedOut(startedAt: number, now: number): boolean {
  return now - startedAt >= SAVE_TIMEOUT_MS;
}

export function undoToastVisible(input: {
  shownAt: number;
  now: number;
  screenReader: boolean;
  dismissed: boolean;
}): boolean {
  if (input.dismissed) return false;
  if (input.screenReader) return true;
  return input.now - input.shownAt < UNDO_TOAST_MS;
}

export function cappedFontScale(fontScale: number, cap: number): number {
  return Math.min(Math.max(fontScale, 1), cap);
}

/** Sky bar under the status bar. Two title lines at the 1.5x cap, so zoom starts below it. */
export function fieldCheckBarHeight(fontScale: number): number {
  const scale = cappedFontScale(fontScale, 1.5);
  const line = Math.ceil(30 * scale);
  const done = Math.max(56, Math.ceil(56 * scale));
  return Math.max(line * 2, done) + 16;
}

/** A programmatic map jump farther than this is a reload, not a finger pan. */
export const MOVE_JUMP_METERS = 50;

export function moveDraftAfterMapMove(input: {
  draft: LatLon;
  reported: LatLon;
  gesture: boolean;
  followMap: boolean;
}): { draft: LatLon; recenter: boolean } {
  if (input.gesture && input.followMap) return { draft: input.reported, recenter: false };
  if (movedMeters(input.draft, input.reported) > MOVE_JUMP_METERS) return { draft: input.draft, recenter: true };
  return { draft: input.draft, recenter: false };
}

export function freshSaveToken(refreshed: string | null | undefined, current: string | null | undefined): string | null {
  const next = (refreshed ?? "").trim() || (current ?? "").trim();
  return next || null;
}

export function checkedSpotToday(input: { checkedAt: string | null; now: Date; saved: boolean }): boolean {
  if (!input.saved) return false;
  return checkedToday(input.checkedAt, input.now);
}

/** Bottom padding that lifts the move pin into the map area above the panel. */
export function movePinPadding(panelHeight: number): number {
  return Math.max(0, Math.round(panelHeight));
}

export function pinAbovePanel(input: { height: number; top: number; panel: number }): number {
  const top = Math.max(0, input.top);
  const panel = Math.max(0, input.panel);
  return top + (input.height - top - panel) / 2;
}

export function offlineSavePlan(online: boolean): "queue" | "send" {
  return online ? "send" : "queue";
}

/** Move mode opens at this zoom, so the scale bar and the old pin share one scale. */
export const MOVE_ZOOM = 18;

/** Meters per screen pixel at a MapLibre zoom. MapLibre zoom uses 512px tiles. */
export function metersPerPixel(latitude: number, zoom = MOVE_ZOOM): number {
  const lat = Number.isFinite(latitude) ? latitude : 0;
  const z = Number.isFinite(zoom) ? zoom : MOVE_ZOOM;
  return (78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}

/** Screen offset of the old pin while the new pin stays in the center. Y grows downward. */
export function wasHereOffset(
  origin: { latitude: number; longitude: number },
  draft: { latitude: number; longitude: number },
  zoom = MOVE_ZOOM,
): { x: number; y: number } {
  const mpp = metersPerPixel(draft.latitude, zoom);
  const north = (origin.latitude - draft.latitude) * 111_320;
  const east = (origin.longitude - draft.longitude) * 111_320 * Math.cos((draft.latitude * Math.PI) / 180);
  return { x: east / mpp, y: -north / mpp };
}

export function fieldChromeTop(input: { safeTop: number; fontScale: number; offline: boolean; tiles?: boolean }): number {
  const bar = fieldCheckBarHeight(input.fontScale);
  const banner = input.offline ? 64 : input.tiles ? 72 : 0;
  return Math.max(0, input.safeTop) + bar + banner + 8;
}

/**
 * Top of Field check's "Part of the map didn't load" banner: 8 dp under the bar
 * as measured. The two-line estimate is 30 dp too tall at 2x when the title fits
 * one line, and the banner then hung 14 dp over Center on me and Zoom in, whose
 * top comes from the measured chrome (VC54-06).
 */
export function fieldTileBannerTop(input: { safeTop: number; fontScale: number; measuredBarBottom?: number }): number {
  const measured = Math.round(Number(input.measuredBarBottom) || 0);
  if (measured > 0) return measured + 8;
  return Math.max(0, input.safeTop) + fieldCheckBarHeight(input.fontScale) + 8;
}

/**
 * Top of Center on me and the zoom column in Field check: under the measured
 * bar and banner when that is lower than the estimate. At 2x the offline
 * banner wraps to three lines and the one-line estimate put the buttons
 * under it (VC53-01).
 */
export function fieldControlsTop(input: { safeTop: number; fontScale: number; offline: boolean; tiles?: boolean; measuredTop?: number }): number {
  const estimate = fieldChromeTop(input);
  const measured = Math.round(Number(input.measuredTop) || 0);
  return measured > 0 ? Math.max(estimate, measured + 8) : estimate;
}

export function moveInstruction(fontScale: number): string {
  if (scaleAtLeast(fontScale, 1.5)) return "Pin stays in the center.";
  return "Drag the map or use the arrows. The pin stays in the center.";
}

/** Spec chip: the plant name plus the spot number, as in "Ocotillo 2". */
export function fieldChipLabel(name: string, spot: number): string {
  const title = name.trim();
  return `${title} ${spot}`;
}

export function gpsAccuracyCopy(meters: number | null): { line: string; weak: boolean } {
  if (meters == null || !Number.isFinite(meters)) {
    return { line: "GPS accuracy unknown", weak: true };
  }
  const rounded = Math.max(1, Math.round(meters));
  return { line: `GPS accuracy ±${rounded} m`, weak: meters > WEAK_GPS_METERS };
}

export function wholeMeters(meters: number): number {
  return Math.max(0, Math.round(meters));
}

/** The old-pin label sits on the crosshair until the move is about 3 m. */
export function showWasHereMarker(meters: number): boolean {
  return Number.isFinite(meters) && meters >= 3;
}

export type FieldLeave = "move" | "queue";

/** Hardware back and Done ask before dropping an unsaved move or a queued save. */
export function fieldCheckLeave(input: { moving: boolean; movedMeters: number; queued: number }): FieldLeave | null {
  if (input.moving && input.movedMeters > 0) return "move";
  if (input.queued > 0) return "queue";
  return null;
}

export function spotWaitingToSave(
  items: readonly { spotId: string; status: string }[],
  spotId: string,
): boolean {
  return items.some((item) => item.spotId === spotId && (item.status === "pending" || item.status === "saving"));
}

/** The reconnect flush uses the same undo toast as a save that went through online. */
export function savedMoveToast(input: {
  kind: string;
  requestId: string;
  spot: number | null;
}): { spot: number; requestId: string } | null {
  if (input.kind !== "move" || input.spot == null) return null;
  return { spot: input.spot, requestId: input.requestId };
}

const REQUEST_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isRequestUuid(value: string): boolean {
  return REQUEST_UUID.test(value);
}

/** RFC 4122 version-4 id. Postgres uuid columns reject anything else. */
export function requestUuid(random?: Uint8Array): string {
  const bytes = new Uint8Array(16);
  const source = random && random.length >= 16 ? random : randomRequestBytes();
  bytes.set(source.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function randomRequestBytes(): Uint8Array {
  const bytes = new Uint8Array(16);
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.getRandomValues === "function") {
    cryptoRef.getRandomValues(bytes);
    return bytes;
  }
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  return bytes;
}

export function newRequestId(): string {
  return requestUuid();
}

/** Calendar day in Quail Creek, which stays on America/Phoenix all year. */
export function phoenixDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function checkedToday(iso: string | null, now: Date): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return phoenixDay(parsed) === phoenixDay(now);
}

/** Asked before "Position confirmed" writes. Plain words, large text, Yes or Cancel. */
export const CONFIRM_SPOT_QUESTION = "Mark this spot as checked?";

/** Standard map-scale steps for the move-mode scale bar. */
export const SCALE_BAR_STEPS = [1, 2, 5, 10, 20] as const;

/**
 * Scale bar for the map at this zoom (VC48-03). MapLibre zoom uses 512px
 * tiles. Picks the longest step that fits in maxWidth, like a standard map
 * scale, and returns its length in dp.
 */
export function scaleBar(latitude: number, zoom: number, maxWidth = 120): { meters: number; width: number } {
  const lat = Number.isFinite(latitude) ? latitude : 0;
  const z = Number.isFinite(zoom) ? zoom : MOVE_ZOOM;
  const perPixel = metersPerPixel(lat, z);
  let meters: number = SCALE_BAR_STEPS[0];
  for (const step of SCALE_BAR_STEPS) {
    if (step / perPixel <= maxWidth) meters = step;
  }
  return { meters, width: Math.max(4, Math.round(Math.min(maxWidth, meters / perPixel))) };
}

/** Pin circle radius on the map, in dp (mapPageScript PIN_RADIUS). */
const LABEL_PIN_RADIUS = 24;
const LABEL_GAP = 4;

/**
 * Where the "Was here" label goes, relative to the centre of the move strip
 * (the moving pin). It sits beside the old spot on the first side that covers
 * no pin and no avoided box (the zoom column, VC53-02) and stays inside the
 * strip: below, above, left, right. It is never shortened: with no such side
 * it returns null and the panel explains the red ring (VC55 item 1).
 */
/** The 'Was here' label's text grows with the system size up to 1.5x, like the field check bar. */
export const WAS_HERE_MAX_SCALE = 1.5;

export function wasHereLabelBox(input: {
  origin: { x: number; y: number };
  pins: readonly { x: number; y: number }[];
  fontScale: number;
  /** Boxes the label must not sit on, such as the zoom column (VC53-02). */
  avoid?: readonly { left: number; top: number; width: number; height: number }[];
  /** The map strip, in the same strip-centre coordinates; the label stays inside it. */
  bounds?: { left: number; top: number; width: number; height: number };
}): { left: number; top: number; width: number; height: number; text: "Was here" } | null {
  // The label text is capped like the rest of the field check chrome, so it fits the strip at 2x.
  const scale = Math.min(WAS_HERE_MAX_SCALE, Math.max(1, Number(input.fontScale) || 1));
  const b0 = input.bounds;
  // Pins under the move panel (outside the strip) are hidden and don't push the label.
  const shown = b0
    ? input.pins.filter((pin) => pin.x >= b0.left && pin.x <= b0.left + b0.width && pin.y >= b0.top && pin.y <= b0.top + b0.height)
    : input.pins;
  const blockers = [input.origin, { x: 0, y: 0 }, ...shown];
  const r = LABEL_PIN_RADIUS + LABEL_GAP;
  // About 0.7 em a character for 17 sp text ("W" is wide), plus padding, border and slack.
  const size = (text: string) => ({ width: Math.ceil(text.length * 17 * 0.7 * scale) + 20, height: Math.ceil(24 * scale) + 4 });
  const outside = (box: { left: number; top: number; width: number; height: number }) => {
    const b = input.bounds;
    if (!b) return 0;
    const across = Math.max(0, b.left - box.left) + Math.max(0, box.left + box.width - (b.left + b.width));
    const down = Math.max(0, b.top - box.top) + Math.max(0, box.top + box.height - (b.top + b.height));
    return across * box.height + down * box.width;
  };
  const covered = (box: { left: number; top: number; width: number; height: number }) =>
    blockers.reduce((sum, pin) => {
      const nx = Math.max(box.left, Math.min(pin.x, box.left + box.width));
      const ny = Math.max(box.top, Math.min(pin.y, box.top + box.height));
      const gap = Math.hypot(pin.x - nx, pin.y - ny);
      return sum + (gap < LABEL_PIN_RADIUS ? LABEL_PIN_RADIUS - gap : 0);
    }, 0) +
    (input.avoid ?? []).reduce((sum, area) => {
      const across = Math.min(box.left + box.width, area.left + area.width + 4) - Math.max(box.left, area.left - 4);
      const down = Math.min(box.top + box.height, area.top + area.height + 4) - Math.max(box.top, area.top - 4);
      return sum + (across > 0 && down > 0 ? across * down : 0);
    }, 0) +
    outside(box);
  // Always the whole phrase, never shortened (VC55 item 1). The clear sides in order:
  // below, above, left, right. None fits inside the strip: no label (null); the
  // panel then explains the red ring instead.
  const text = "Was here" as const;
  const { width, height } = size(text);
  const { x, y } = input.origin;
  const sides = [
    { left: x - width / 2, top: y + r, width, height, text },
    { left: x - width / 2, top: y - r - height, width, height, text },
    { left: x - r - width, top: y - height / 2, width, height, text },
    { left: x + r, top: y - height / 2, width, height, text },
  ];
  return sides.find((box) => covered(box) === 0) ?? null;
}

/** The panel line shown when the 'Was here' label can't fit on the map strip (VC55 item 1). */
export const WAS_HERE_KEY = "○ Red ring = where it was.";

/**
 * Move panel arrows: one row of four at normal text, two rows (Up Down /
 * Left Right) once the labels grow, so no arrow hides below Cancel/Save (VC50-07).
 */
export function moveArrowLayout(fontScale: number): "row" | "grid" {
  return scaleAtLeast(fontScale, 1.3) ? "grid" : "row";
}

/** Android reports 1.3x text as 1.2999999523 (VC52-01): compare with a little slack. */
export const SCALE_EPSILON = 0.01;

export function scaleAtLeast(fontScale: number, threshold: number): boolean {
  return (Number(fontScale) || 1) >= threshold - SCALE_EPSILON;
}

/** The selected step chip carries a tick at every text size (VC53 item 6). */
export function stepChipLabel(size: number, selected: number): string {
  return size === selected ? `✓ ${size} m` : `${size} m`;
}

/** The open spot card takes at most half the screen; its contents scroll (VC53 item 1). */
export const FIELD_CARD_MAX_FRACTION = 0.5;
/** Less map than this between the button stack and the card: hide the buttons. */
export const FIELD_CARD_MIN_GAP = 96;

export function fieldCardMaxHeight(screenHeight: number): number {
  return Math.floor(Math.max(0, Number(screenHeight) || 0) * FIELD_CARD_MAX_FRACTION);
}

/**
 * The stack bottom to judge the card gap by. A measurement taken while Show
 * list and Filters were stacked is one 56dp row (and its 8dp gap) too tall
 * once they share a row (VC53 item 1, emulator 2x recheck).
 */
export function fieldStackBottom(input: { measured: number; measuredStacked: boolean; stacked: boolean }): number {
  const measured = Math.max(0, Math.round(Number(input.measured) || 0));
  return input.measuredStacked && !input.stacked ? Math.max(0, measured - (56 + 8)) : measured;
}

/**
 * With a spot card open: the map left between the bottom of Center on me /
 * Show list / Filters and the top of the card. Under 96dp the three buttons
 * hide until the card closes (VC53 item 1c).
 */
export function fieldCardChrome(input: { screenHeight: number; cardHeight: number; stackBottom: number }): { gap: number; hideControls: boolean } {
  const card = Math.max(0, Math.round(Number(input.cardHeight) || 0));
  const gap = Math.round(input.screenHeight - card - Math.max(0, Number(input.stackBottom) || 0));
  return { gap, hideControls: card > 0 && gap < FIELD_CARD_MIN_GAP };
}

/**
 * Height the move panel needs, in dp, from the panel's own styles: the title,
 * the tip, the arrows, the step chips, the pinned footer line ("Moved N m" and
 * the cue), Cancel/Save and their padding. Panel text is capped at 1.5x (VC50-07).
 */
/**
 * The pinned part of the move panel: the footer (one 48dp line below 1.5x; from
 * 1.5x "Moved" on its own line and the cue as a full-width 48dp button), 8dp,
 * Cancel/Save (56) and 16dp under them plus the gesture inset (VC55 item 3).
 */
export function movePinnedHeight(fontScale: number, safeBottom = 0): number {
  const footer = scaleAtLeast(fontScale, 1.5) ? MOVE_FOOTER_STACKED : MOVE_FOOTER_LINE;
  return footer + 8 + 56 + 16 + Math.max(0, Math.round(Number(safeBottom) || 0));
}

/** "Moved 5 m" with non-breaking spaces, so it never splits (VC55 item 3, vc56 item 1). */
export function movedLabel(meters: number): string {
  return `Moved\u00a0${meters}\u00a0m`;
}

export function movePanelHeight(fontScale: number, safeBottom = 0): number {
  const scale = Math.min(Math.max(fontScale || 1, 1), 1.5);
  const line = Math.ceil(28 * scale);
  const titleLine = Math.ceil(24 * scale);
  const title = 16 + titleLine;
  const tipLines = scaleAtLeast(fontScale, 1.5) ? 1 : 2;
  const tip = tipLines * line;
  const arrows = moveArrowLayout(fontScale) === "row" ? 56 : 56 * 2 + 8;
  // The step chips alone: "Moved N m" lives in the pinned footer line (VC54 c).
  const steps = 56;
  const panel = 16 + tip + 8 + arrows + 8 + steps + 16;
  const actions = movePinnedHeight(fontScale, safeBottom);
  return 2 + title + panel + actions;
}

/**
 * The move-mode map strip: 40% of the screen when the panel still fits under
 * it, never less than 30%. A banner or a tall top bar takes room from the
 * strip first (VC50-07). At 1.5x text and up the strip may drop until the top
 * bar and strip together are 35% of the screen, so the panel fits without
 * scrolling unless the plant name wraps (VC53 item 3). Offline in move mode the
 * strip never drops under 35% of the screen; the panel scrolls instead (VC54 b).
 */
export function moveStripMinHeight(input: { screenHeight: number; topChrome: number; fontScale: number; safeBottom?: number; offline?: boolean }): number {
  const most = Math.ceil(input.screenHeight * 0.4);
  const scaled = scaleAtLeast(input.fontScale, 1.5)
    ? Math.max(0, Math.ceil(input.screenHeight * 0.35) - Math.max(0, Math.round(input.topChrome)))
    : Math.ceil(input.screenHeight * 0.3);
  // Offline, the banner moves into the panel and the strip keeps 35% of the screen (VC54 b);
  // from 1.5x it keeps 35% online too (VC55 item 2).
  const least = input.offline || scaleAtLeast(input.fontScale, 1.5) ? Math.max(scaled, Math.ceil(input.screenHeight * 0.35)) : scaled;
  const left = Math.floor(input.screenHeight - input.topChrome - movePanelHeight(input.fontScale, input.safeBottom ?? 0));
  const strip = Math.max(least, Math.min(most, left));
  // vc56 item 1: the first arrow row (after a title of up to two lines) and 8dp
  // must sit above the fade without scrolling. On a short screen the strip gives
  // up just that much, never below 30% of the screen.
  const scale = Math.min(Math.max(input.fontScale || 1, 1), 1.5);
  const firstRow = 16 + 2 * Math.ceil(24 * scale) + 8 + 56;
  const need = Math.max(0, Math.round(input.topChrome)) + 2 + movePinnedHeight(input.fontScale, input.safeBottom ?? 0) + firstRow + 16 + 8;
  const roomy = Math.floor(input.screenHeight - need);
  return strip > roomy ? Math.max(Math.ceil(input.screenHeight * 0.3), roomy) : strip;
}

/** The pinned footer line above Cancel and Save: "Moved N m" and the cue (VC54 c). */
export const MOVE_FOOTER_LINE = 48;

/** From 1.5x the footer stacks: "Moved N m" (48dp line) over the full-width 48dp cue (VC55 item 3). */
export const MOVE_FOOTER_STACKED = 48 + 48;

/** The pin being moved is drawn as a ghost at this opacity (VC54 a). */
export const WAS_HERE_GHOST_OPACITY = 0.4;

/** Map pin opacity in field check: the spot being moved is a 40% ghost (VC54 a). */
export function fieldPinOpacity(
  pin: { id: string; number: number },
  moving: { plantId: string; number: number } | null | undefined,
): number {
  return moving && moving.plantId === pin.id && moving.number === pin.number ? WAS_HERE_GHOST_OPACITY : 1;
}

/**
 * Scroll offset after a tap on "More controls below": the step chips' bottom
 * sits 8dp above the footer divider, within the scroll range (VC54 d).
 */
export function cueScrollTarget(input: { stepY: number; stepHeight: number; view: number; content: number }): number {
  const want = input.stepY + input.stepHeight - input.view + 8;
  const end = Math.max(0, input.content - input.view);
  return Math.max(0, Math.min(end, Math.round(want)));
}

/**
 * Footer status line in move mode. Offline is always said here (vc56 item 1):
 * "Moved 0 m · Offline", with non-breaking spaces so the line can only wrap
 * after the dot.
 */
export function moveStatusLabel(meters: number, offline: boolean): string {
  const moved = movedLabel(meters);
  return offline ? `${moved}\u00a0· Offline` : moved;
}

/** The fade at the bottom of the move panel's scroll area. */
export const MOVE_FADE_HEIGHT = 16;

/**
 * vc56 item 1: where the first arrow row ends in the move panel's scroll area,
 * before any scrolling. The panel reads: the title (two lines at most), the
 * Up/Down row, then the helper lines. `aboveFade` is the room between the row's
 * bottom and the top of the fade.
 */
export function moveArrowClearance(input: { screenHeight: number; topChrome: number; fontScale: number; safeBottom?: number; offline?: boolean }): {
  rowHeight: number;
  rowBottom: number;
  scrollHeight: number;
  aboveFade: number;
} {
  const strip = moveStripMinHeight(input);
  const panel = input.screenHeight - Math.max(0, Math.round(input.topChrome)) - strip;
  const scrollHeight = panel - 2 - movePinnedHeight(input.fontScale, input.safeBottom ?? 0);
  const scale = Math.min(Math.max(input.fontScale || 1, 1), 1.5);
  const title = 2 * Math.ceil(24 * scale);
  const rowHeight = 56;
  const rowBottom = 16 + title + 8 + rowHeight;
  // MOVE_FADE_HEIGHT matches styles.fade in FieldCheckMode.
  return { rowHeight, rowBottom, scrollHeight, aboveFade: scrollHeight - MOVE_FADE_HEIGHT - rowBottom };
}
