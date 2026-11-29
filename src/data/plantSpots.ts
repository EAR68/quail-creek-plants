import { distanceMeters, type LatLon } from "@/data/distance";
import { plantFooterIsSticky } from "@/data/plantFooter";
import type { PlantLocation } from "@/data/types";
import { theme } from "@/theme/theme";

/**
 * Madera Clubhouse at Quail Creek, 2055 E. Quail Crossing Blvd, Green Valley.
 * The HOA publishes that address. The coordinate is the clubhouse building.
 * Nearest spot uses it only when the phone's location is not already allowed.
 */
export const CLUBHOUSE: LatLon = {
  latitude: 31.892692,
  longitude: -110.941624,
};

export const CLUBHOUSE_NOTE = "Closest to the clubhouse";
export const USE_MY_LOCATION_LABEL = "Use my location";
export const SHOW_ALL_PLANTS_LABEL = "✕ Show all plants";
export const OTHER_PIN_OPACITY = 0.35;
export const SPOT_PIN_COLOR = theme.colors.terracotta;

const PRIVATE_FIELDS = [
  "private_note",
  "privateNote",
  "owner_ok_at",
  "owner_ok_by",
  "ownerOkAt",
  "ownerOkBy",
  "created_at",
  "updated_at",
] as const;

export type SpotPermission = "granted" | "undetermined" | "permanently-denied";

export type SpotActionKind = "where" | "back" | "nearest" | "all";

export type SpotAction = {
  kind: SpotActionKind;
  label: string;
  spot?: number;
};

/** A bundled spot has no status. Anything else must say approved. */
export function isPublicSpotStatus(status: unknown): boolean {
  if (status == null) return true;
  return status === "approved";
}

export function spotPermissionKind(input: { status: string; canAskAgain: boolean }): SpotPermission {
  if (input.status === "granted") return "granted";
  if (input.status === "denied" && input.canAskAgain === false) return "permanently-denied";
  return "undetermined";
}

/** The system prompt runs only from the Use my location control. */
export function locationRequestAllowed(reason: "mount" | "focus" | "press"): boolean {
  return reason === "press";
}

export function foundInLine(count: number): string {
  const word = count === 1 ? "spot" : "spots";
  return `Found in ${count} ${word} around Quail Creek`;
}

export function spotAccessLabel(plantName: string, spot: number): string {
  return `${plantName} spot ${spot}`;
}

export function seeAllBanner(count: number, plantName: string): string {
  const word = count === 1 ? "spot" : "spots";
  return `Showing all ${count} ${plantName} ${word}`;
}

export function seeAllLabel(count: number): string {
  return `See where (${count} spots)`;
}

/** Approved spots, the same count as the map banner "Showing all N spots". */
export function loggedSpotCount(spots: readonly { status?: string }[] | undefined): number {
  return visibleSpots(spots ?? []).length;
}

export function visibleSpots<T extends { status?: string }>(spots: readonly T[]): T[] {
  return spots
    .filter((spot) => isPublicSpotStatus(spot.status))
    .map((spot) => {
      const copy: Record<string, unknown> = { ...spot };
      for (const key of PRIVATE_FIELDS) delete copy[key];
      return copy as T;
    });
}

export function parseSpotParam(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return null;
  const spot = Number(raw);
  return spot >= 1 ? spot : null;
}

export function plantSpotActions(input: {
  count: number;
  openedSpot: number | null;
  nearestSpot: number;
}): SpotAction[] {
  if (input.count <= 0) return [];
  if (input.count === 1) return [{ kind: "where", label: "See where", spot: 1 }];
  const seeWhere = { kind: "all" as const, label: seeAllLabel(input.count) };
  if (input.openedSpot && input.openedSpot >= 1 && input.openedSpot <= input.count) {
    return [{ kind: "back", label: "Back to this spot", spot: input.openedSpot }, seeWhere];
  }
  return [seeWhere];
}

export function nearestIndex(spots: readonly LatLon[], origin: LatLon): number {
  let best = 0;
  let bestMeters = Infinity;
  spots.forEach((spot, index) => {
    const meters = distanceMeters(origin, spot);
    if (meters < bestMeters) {
      best = index;
      bestMeters = meters;
    }
  });
  return best;
}

export function nearestSpotPlan(input: {
  spots: readonly LatLon[];
  permission: SpotPermission;
  known: boolean;
  device: LatLon | null;
  /** Age of the GPS sample at screen open. Missing or five minutes and older is not a fresh fix. */
  fixAgeMs?: number | null;
  clubhouse?: LatLon;
}): {
  spot: number;
  origin: "device" | "stored";
  note: string | null;
  showUseMyLocation: boolean;
  requestOnMount: false;
} {
  const fresh =
    input.permission === "granted" &&
    input.device != null &&
    typeof input.fixAgeMs === "number" &&
    input.fixAgeMs >= 0 &&
    input.fixAgeMs < 5 * 60 * 1000;
  if (!fresh || !input.device) {
    return {
      spot: 1,
      origin: "stored",
      note: null,
      showUseMyLocation: input.known && input.permission === "undetermined",
      requestOnMount: false,
    };
  }
  const index = input.spots.length > 0 ? nearestIndex(input.spots, input.device) : 0;
  return {
    spot: index + 1,
    origin: "device",
    note: null,
    showUseMyLocation: false,
    requestOnMount: false,
  };
}

/** The spot the user tapped. A missing number is not the first pin on the list. */
export function pinForSpot<T extends { id: string; number: number }>(
  pins: readonly T[],
  id: string,
  spot: number | null,
): T | null {
  const matches = pins.filter((pin) => pin.id === id);
  if (matches.length === 0) return null;
  if (spot == null) return matches[0] ?? null;
  return matches.find((pin) => pin.number === spot) ?? null;
}

export function seeAllPinPaint<T extends { id: string; number: number; name: string }>(
  pins: readonly T[],
  plantId: string,
): (T & { opacity: number; color: string; numbered: boolean; accessLabel: string })[] {
  return pins.map((pin) => {
    const mine = pin.id === plantId;
    const plantName = pin.name.split("\n")[0] || pin.name;
    return {
      ...pin,
      opacity: mine ? 1 : OTHER_PIN_OPACITY,
      color: mine ? SPOT_PIN_COLOR : theme.colors.saguaro,
      numbered: mine,
      accessLabel: spotAccessLabel(plantName, pin.number),
    };
  });
}

export function spotBounds(spots: readonly LatLon[]): { west: number; south: number; east: number; north: number } | null {
  if (spots.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const spot of spots) {
    west = Math.min(west, spot.longitude);
    east = Math.max(east, spot.longitude);
    south = Math.min(south, spot.latitude);
    north = Math.max(north, spot.latitude);
  }
  return { west, south, east, north };
}

/** Top inset for the see-all camera. It is the banner's measured height. */
export function seeAllTopPadding(bannerHeight: number): number {
  if (!(bannerHeight > 0)) return 0;
  return Math.round(bannerHeight);
}

export function spotActionBlockHeight(input: {
  buttonCount: number;
  fontScale: number;
  hasNote: boolean;
  hasLink: boolean;
}): number {
  const scale = Math.max(0.1, Number(input.fontScale) || 1);
  const text = theme.lineHeight.bodyLarge * scale;
  const button = Math.max(theme.size.button, text + theme.space.sm * 2);
  const link = Math.max(theme.size.minTap, text);
  const note = theme.lineHeight.caption * scale;
  const gap = theme.space.sm;
  const frame = theme.space.sm + theme.space.md;
  const buttons = input.buttonCount > 0 ? input.buttonCount * button + (input.buttonCount - 1) * gap : 0;
  return frame + buttons + (input.hasNote ? gap + note : 0) + (input.hasLink ? gap + link : 0);
}

export function spotActionsAreSticky(blockHeight: number, windowHeight: number): boolean {
  return plantFooterIsSticky(blockHeight, windowHeight);
}

export function spotMapParams(
  plantId: string,
  action: SpotAction,
): { plant: string; spot?: string; spots?: string } {
  if (action.kind === "all") return { plant: plantId, spots: "all" };
  return { plant: plantId, spot: String(action.spot ?? 1) };
}

export function plantSpotState(input: {
  spots: readonly (PlantLocation & { status?: string })[];
  openedSpot: number | null;
  permission: SpotPermission;
  known: boolean;
  device: LatLon | null;
  fixAgeMs?: number | null;
  fontScale: number;
  windowHeight: number;
}): {
  count: number;
  found: string | null;
  actions: SpotAction[];
  note: string | null;
  showUseMyLocation: boolean;
  sticky: boolean;
  requestOnMount: false;
} {
  const spots = visibleSpots(input.spots);
  const nearest = nearestSpotPlan({
    spots,
    permission: input.permission,
    known: input.known,
    device: input.device,
    fixAgeMs: input.fixAgeMs,
  });
  const actions = plantSpotActions({
    count: spots.length,
    openedSpot: input.openedSpot,
    nearestSpot: nearest.spot,
  });
  const hasNote = false;
  const hasLink = false;
  void nearest;
  const height = spotActionBlockHeight({
    buttonCount: actions.length,
    fontScale: input.fontScale,
    hasNote,
    hasLink,
  });
  return {
    count: spots.length,
    found: spots.length > 0 ? foundInLine(spots.length) : null,
    actions,
    note: hasNote ? nearest.note : null,
    showUseMyLocation: hasLink,
    sticky: spotActionsAreSticky(height, input.windowHeight),
    requestOnMount: false,
  };
}
