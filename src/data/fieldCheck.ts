import { distanceMeters, type LatLon } from "@/data/distance";

export const LARGE_MOVE_METERS = 50;
export const SAVE_TIMEOUT_MS = 15_000;
export const UNDO_TOAST_MS = 10_000;
export const HOLD_REPEAT_MS = 400;
export const WEAK_GPS_METERS = 15;

export const PIN_MOVE_HINT = "Long press to move this pin. The Move pin button does the same thing.";
export const PIN_MOVE_ACTION = { name: "longpress", label: "Move pin" } as const;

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
  accessibilityActions: readonly [{ name: "longpress"; label: "Move pin" }];
} {
  return {
    accessibilityLabel: `${name}, spot ${spot}`,
    accessibilityHint: PIN_MOVE_HINT,
    accessibilityActions: [PIN_MOVE_ACTION],
  };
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

export function moveInstruction(fontScale: number): string {
  if (fontScale >= 1.5) return "Pin stays in the center.";
  return "Drag the map or use the arrows. The pin stays in the center.";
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
