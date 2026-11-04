import { distanceMeters, type LatLon } from "@/data/distance";
import { CLUBHOUSE, visibleSpots } from "@/data/plantSpots";
import { theme } from "@/theme/theme";

export const SPOT_PIN_DP = 60;
export const SPOT_BORDER_DP = 3;
export const SPOT_RING_DP = 4;
export const SELECTED_SPOT_DP = 72;
export const NUMBERED_SPOT_OPACITY = 0.5;

export type SpotSource = {
  id?: string;
  latitude: number;
  longitude: number;
  pathName?: string;
  note?: string;
  status?: string;
  privateYard?: boolean;
};

export type OrderedSpot = {
  id: string;
  latitude: number;
  longitude: number;
  pathName?: string;
  note?: string;
  place: string;
  number: number;
  meters: number;
  curatorIndex: number;
};

export type SpotPhoto = {
  file: string;
  caption: string;
  sortOrder?: number;
  locationId?: string | null;
  remoteUri?: string;
};

export type PhotoGroup = {
  spotId: string | null;
  spotNumber: number | null;
  title: string;
  photos: SpotPhoto[];
  preview: SpotPhoto[];
  moreLabel: string | null;
};

const MILE = 1609.344;

export function isLargeSpotText(fontScale: number): boolean {
  return fontScale >= 1.3;
}

/** A fix newer than this may number spots nearest-first. Five minutes. */
export const SPOT_FIX_MAX_AGE_MS = 5 * 60 * 1000;

/** When the GPS sample was taken. `ageAtArrivalMs` is how old it already was when the phone received it. */
export function spotFixTakenAt(receivedAt: number, ageAtArrivalMs: number | null | undefined): number | null {
  if (!Number.isFinite(receivedAt)) return null;
  const age = ageAtArrivalMs == null || !Number.isFinite(ageAtArrivalMs) ? 0 : Math.max(0, ageAtArrivalMs);
  return receivedAt - age;
}

/** Age of a stored fix at `now`. A fake clock can be passed in tests. */
export function spotFixAgeMs(takenAt: number | null | undefined, now: number): number | null {
  if (takenAt == null || !Number.isFinite(takenAt) || !Number.isFinite(now)) return null;
  return Math.max(0, now - takenAt);
}

/** The user's position when the fix is still fresh. Otherwise numbering stays in stored order. */
export function freshSpotOrigin(fix: LatLon | null | undefined, ageMs: number | null | undefined): LatLon | null {
  if (!fix || ageMs == null || !Number.isFinite(ageMs) || ageMs < 0 || ageMs >= SPOT_FIX_MAX_AGE_MS) return null;
  return fix;
}

/** Wait until we know whether a fresh fix exists, then lock. A later move does not reopen it. */
export function spotOrderReady(input: { permissionKnown: boolean; phase: string; fix: LatLon | null }): boolean {
  if (!input.permissionKnown) return false;
  if (input.fix) return true;
  return input.phase !== "idle" && input.phase !== "asking";
}

/** The first order for a screen stays put while the phone moves. */
export function lockSpotOrder<T>(locked: { key: string; value: T } | null, key: string, value: T): { key: string; value: T } {
  if (locked && locked.key === key) return locked;
  return { key, value };
}

export function spotZoomAnnouncement(spot: number): string {
  return `Spot ${spot} selected, zoomed in.`;
}

export function spotSelection(spot: number): { listOpen: false; spot: number; announcement: string } {
  return { listOpen: false, spot, announcement: spotZoomAnnouncement(spot) };
}

export function mapSpotOrder(
  spots: readonly SpotSource[],
  input: { device?: LatLon | null; fixAgeMs?: number | null; permissionGranted?: boolean },
): OrderedSpot[] {
  const visible = visibleSpots(spots);
  const origin = freshSpotOrigin(input.device ?? null, input.fixAgeMs ?? null);
  const ranked = visible.map((spot, curatorIndex) => ({
    spot,
    curatorIndex,
    meters: distanceMeters(origin ?? CLUBHOUSE, spot),
  }));
  if (origin) ranked.sort((a, b) => a.meters - b.meters || a.curatorIndex - b.curatorIndex);
  return ranked.map((row, index) => ({
    id: row.spot.id || `spot-${row.curatorIndex + 1}`,
    latitude: row.spot.latitude,
    longitude: row.spot.longitude,
    ...(row.spot.pathName ? { pathName: row.spot.pathName } : {}),
    ...(row.spot.note ? { note: row.spot.note } : {}),
    place: row.spot.pathName?.trim() || "",
    number: index + 1,
    meters: row.meters,
    curatorIndex: row.curatorIndex,
  }));
}

export function spotMiles(meters: number, words: boolean): string {
  const tenths = Math.round((meters / MILE) * 10) / 10;
  return `${tenths.toFixed(1)} ${words ? "miles" : "mi"}`;
}

/** A real road or place. The Spot N fallback is not a place name. */
export function roadName(spot: OrderedSpot): string | null {
  const place = spot.place.trim();
  if (!place || place === `Spot ${spot.number}`) return null;
  return place;
}

export function cameFromLabel(spot: OrderedSpot): string {
  const road = roadName(spot);
  return road ? `You came from Spot ${spot.number} · along ${road}` : `You came from Spot ${spot.number}`;
}

export function spotPinAccessLabel(plantName: string, spot: OrderedSpot, fromClubhouse: boolean): string {
  const road = roadName(spot);
  const place = road ? `, near ${road}` : "";
  if (fromClubhouse) return `${plantName} spot ${spot.number}${place}`;
  return `${plantName} spot ${spot.number}${place}, ${spotMiles(spot.meters, true)}`;
}

export function spotCameraPadding(bannerHeight: number, sheetHeight: number): {
  top: number;
  right: number;
  bottom: number;
  left: number;
} {
  return {
    top: bannerHeight > 0 ? Math.round(bannerHeight) : 0,
    right: 64,
    bottom: sheetHeight > 0 ? Math.round(sheetHeight) : 0,
    left: 16,
  };
}

export function spotBannerCopy(count: number, plantName: string, selected: number | null): string {
  if (selected && selected > 0) return `Spot ${selected} of ${count}`;
  const word = count === 1 ? "spot" : "spots";
  return `Showing all ${count} ${plantName} ${word}`;
}

export function seeWhereLabel(count: number): string {
  if (count <= 1) return "See where";
  return `See where (${count} spots)`;
}

function photoCountPhrase(count: number): string {
  return count === 1 ? "1 photo" : `${count} photos`;
}

export function spotSheetModel(input: {
  plantName: string;
  spots: readonly OrderedSpot[];
  selected: number | null;
  listOpen: boolean;
  fontScale: number;
  photoCounts: Readonly<Record<number, number>>;
  fromClubhouse?: boolean;
}): {
  prompt: string | null;
  closest: { number: number; label: string; go: string } | null;
  listButton: string | null;
  rows: { number: number; label: string; go: string }[];
  summary: string | null;
  openButton: string | null;
  neighbors: string | null;
  previous: number | null;
  next: number | null;
  allSpots: string | null;
  showAllSpots: string | null;
  announcement: string | null;
  selectedNumber: number | null;
  stacked: boolean;
} {
  const large = isLargeSpotText(input.fontScale);
  const count = input.spots.length;
  const fromClubhouse = input.fromClubhouse === true;
  const rowLabel = (spot: OrderedSpot) => {
    const road = roadName(spot);
    if (fromClubhouse) return road ? `Spot ${spot.number} · near ${road}` : `Spot ${spot.number}`;
    const distance = spotMiles(spot.meters, false);
    return road ? `Spot ${spot.number} · near ${road} · ${distance}` : `Spot ${spot.number} · ${distance}`;
  };
  if (input.selected) {
    const spot = input.spots.find((item) => item.number === input.selected) ?? input.spots[0];
    return {
      prompt: null,
      closest: null,
      listButton: null,
      rows: [],
      summary: spot
        ? fromClubhouse
          ? `Spot ${spot.number}`
          : `Spot ${spot.number} · ${spotMiles(spot.meters, false)} away`
        : null,
      openButton: "See photos",
      neighbors: null,
      previous: null,
      next: null,
      allSpots: null,
      showAllSpots: count > 1 ? "Show all spots" : null,
      announcement: spotZoomAnnouncement(input.selected),
      selectedNumber: spot?.number ?? input.selected,
      stacked: large,
    };
  }
  const closest = input.spots[0] ?? null;
  return {
    prompt: large || input.listOpen ? null : "Tap a numbered spot, or pick one:",
    closest: large || input.listOpen || !closest ? null : { number: closest.number, label: rowLabel(closest), go: "Go here" },
    listButton: input.listOpen || count < 2 ? null : `Show list of all ${count} spots`,
    rows: input.listOpen ? input.spots.map((spot) => ({ number: spot.number, label: rowLabel(spot), go: "Go here" })) : [],
    summary: null,
    openButton: null,
    neighbors: null,
    previous: null,
    next: null,
    allSpots: null,
    showAllSpots: null,
    announcement: null,
    selectedNumber: null,
    stacked: large,
  };
}

function sortPhotos(photos: readonly SpotPhoto[]): SpotPhoto[] {
  return photos
    .map((photo, index) => ({ photo, index, sort: photo.sortOrder ?? index + 1 }))
    .sort((a, b) => a.sort - b.sort || a.index - b.index)
    .map((row) => row.photo);
}

function photosForSpot(photos: readonly SpotPhoto[], spotId: string): SpotPhoto[] {
  return sortPhotos(photos.filter((photo) => photo.locationId === spotId));
}

function loosePhotos(photos: readonly SpotPhoto[], spotIds: ReadonlySet<string>): SpotPhoto[] {
  return sortPhotos(photos.filter((photo) => !photo.locationId || !spotIds.has(photo.locationId)));
}

function spotGroupTitle(spot: OrderedSpot, count: number): string {
  const photos = photoCountPhrase(count);
  const fallback = `Spot ${spot.number}`;
  if (!spot.place.trim() || spot.place.trim() === fallback) return `${fallback} (${photos})`;
  return `${fallback} · ${spot.place} (${photos})`;
}

function spotGroup(spot: OrderedSpot, photos: readonly SpotPhoto[], showAll: boolean, heroFile?: string): PhotoGroup {
  const sorted = photosForSpot(photos, spot.id);
  const afterHero = heroFile ? sorted.filter((photo) => photo.file !== heroFile) : sorted;
  const preview = showAll ? sorted : afterHero.slice(0, 2);
  const more = (showAll ? sorted.length : afterHero.length) - preview.length;
  return {
    spotId: spot.id,
    spotNumber: spot.number,
    title: spotGroupTitle(spot, sorted.length),
    photos: sorted,
    preview,
    moreLabel: more > 0 ? `+ ${more} more from Spot ${spot.number}` : null,
  };
}

function otherGroup(photos: readonly SpotPhoto[], plantName: string): PhotoGroup | null {
  if (photos.length === 0) return null;
  return {
    spotId: null,
    spotNumber: null,
    title: `More ${plantName} photos (spot not recorded)`,
    photos: [...photos],
    preview: photos.slice(0, 2),
    moreLabel: photos.length > 2 ? `+ ${photos.length - 2} more of these` : null,
  };
}

export function groupPhotosForPin(input: {
  photos: readonly SpotPhoto[];
  spots: readonly OrderedSpot[];
  openedNumber: number;
  expanded: boolean;
  plantName?: string;
}): {
  note: string | null;
  title: string | null;
  photos: SpotPhoto[];
  expandLabel: string | null;
  collapseLabel: string | null;
  groups: PhotoGroup[];
} {
  const opened = input.spots.find((spot) => spot.number === input.openedNumber) ?? null;
  const ids = new Set(input.spots.map((spot) => spot.id));
  const mine = opened ? photosForSpot(input.photos, opened.id) : [];
  const loose = loosePhotos(input.photos, ids);
  const groups = [
    ...[...input.spots].sort((a, b) => {
      if (a.number === input.openedNumber) return -1;
      if (b.number === input.openedNumber) return 1;
      return a.number - b.number;
    }).map((spot) => spotGroup(spot, input.photos, true)),
  ];
  const other = otherGroup(loose, input.plantName ?? "plant");
  if (other) groups.push({ ...other, preview: other.photos, moreLabel: null });
  if (mine.length === 0) {
    return {
      note: "No photos from this spot yet",
      title: null,
      photos: [],
      expandLabel: null,
      collapseLabel: null,
      groups,
    };
  }
  if (!input.expanded) {
    const more = input.photos.length - mine.length;
    return {
      note: null,
      title: `Photos from Spot ${input.openedNumber} (${mine.length})`,
      photos: mine,
      expandLabel: `See photos from all ${input.spots.length} spots (${more} more)`,
      collapseLabel: null,
      groups: [],
    };
  }
  return {
    note: null,
    title: null,
    photos: [],
    expandLabel: null,
    collapseLabel: `Show only Spot ${input.openedNumber} photos`,
    groups,
  };
}

export function groupPhotosForList(input: {
  photos: readonly SpotPhoto[];
  spots: readonly OrderedSpot[];
  permissionGranted?: boolean;
  plantName?: string;
}): {
  hero: SpotPhoto | null;
  groups: PhotoGroup[];
  mapLabel: string | null;
} {
  const single = input.spots.length <= 1;
  const heroFile = sortPhotos(input.photos)[0]?.file;
  const spotOrder = [...input.spots].sort((a, b) => a.number - b.number);
  const groups = spotOrder.map((spot) => spotGroup(spot, input.photos, single, single ? undefined : heroFile));
  const other = otherGroup(loosePhotos(input.photos, new Set(input.spots.map((spot) => spot.id))), input.plantName ?? "plant");
  if (other) groups.push(single ? { ...other, preview: other.photos, moreLabel: null } : other);
  const sorted = sortPhotos(input.photos);
  return {
    hero: sorted[0] ?? null,
    groups,
    mapLabel: input.spots.length > 1 ? `See all ${input.spots.length} spots on the map` : null,
  };
}

const CLUSTER_PX = 54;
const METERS_PER_PIXEL = 156543.03392;

/** Screen size of one pixel at this latitude and zoom. */
export function metersPerPixel(latitude: number, zoom: number): number {
  return (METERS_PER_PIXEL * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
}

export function spotsOverlapAtZoom(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
  zoom: number,
  clusterPx = CLUSTER_PX,
): boolean {
  const meters = distanceMeters(a, b);
  const latitude = (a.latitude + b.latitude) / 2;
  return meters <= metersPerPixel(latitude, zoom) * clusterPx;
}

export function mergedSpotAccessLabel(plantName: string, numbers: readonly number[]): string {
  const sorted = [...numbers].sort((left, right) => left - right);
  if (sorted.length <= 1) return `${plantName} spot ${sorted[0] ?? 1}`;
  const list =
    sorted.length === 2
      ? `${sorted[0]} and ${sorted[1]}`
      : `${sorted.slice(0, -1).join(", ")}, and ${sorted[sorted.length - 1]}`;
  return `${plantName} spots ${list}, tap to zoom in`;
}

export type MergedSpotPin = {
  numbers: number[];
  label: string;
  accessLabel: string;
  latitude: number;
  longitude: number;
  color: string;
  opacity: number;
  radius: number;
  stroke: string;
  strokeWidth: number;
  tappable: boolean;
  zoomIn: boolean;
};

/** Group this plant's spots that would share a cluster circle at the fitted zoom. */
export function mergeOverlappingSpots(input: {
  plantName: string;
  spots: readonly { number: number; latitude: number; longitude: number }[];
  zoom: number;
  clusterPx?: number;
}): MergedSpotPin[] {
  const parent = input.spots.map((_, index) => index);
  const find = (index: number): number => (parent[index] === index ? index : (parent[index] = find(parent[index]!)));
  const unite = (left: number, right: number) => {
    parent[find(left)] = find(right);
  };
  for (let left = 0; left < input.spots.length; left += 1) {
    for (let right = left + 1; right < input.spots.length; right += 1) {
      const a = input.spots[left]!;
      const b = input.spots[right]!;
      if (spotsOverlapAtZoom(a, b, input.zoom, input.clusterPx)) unite(left, right);
    }
  }
  const groups = new Map<number, { number: number; latitude: number; longitude: number }[]>();
  input.spots.forEach((spot, index) => {
    const root = find(index);
    const list = groups.get(root) ?? [];
    list.push(spot);
    groups.set(root, list);
  });
  return [...groups.values()].map((group) => {
    const numbers = group.map((spot) => spot.number).sort((left, right) => left - right);
    const merged = numbers.length > 1;
    return {
      numbers,
      label: numbers.join(" + "),
      accessLabel: mergedSpotAccessLabel(input.plantName, numbers),
      latitude: group.reduce((sum, spot) => sum + spot.latitude, 0) / group.length,
      longitude: group.reduce((sum, spot) => sum + spot.longitude, 0) / group.length,
      color: theme.colors.terracotta,
      opacity: 1,
      radius: SPOT_PIN_DP / 2,
      stroke: "#FFFFFF",
      strokeWidth: 3,
      tappable: true,
      zoomIn: merged,
    };
  });
}

export const OTHER_CLUSTER_COLOR = theme.colors.sandDeep;
export const OTHER_CLUSTER_OPACITY = 0.35;
export const OTHER_PIN_STROKE = theme.colors.ink;
export const OTHER_PIN_STROKE_DP = 1;

export function paintSpotModePins<T extends { id: string; name: string; number: number; latitude: number; longitude: number }>(
  input: {
    pins: readonly T[];
    plantId: string;
    plantName: string;
    ordered: readonly OrderedSpot[];
    selected: number | null;
    fromClubhouse: boolean;
  },
): (T & {
  opacity: number;
  color: string;
  numbered: boolean;
  tappable: boolean;
  radius: number;
  accessLabel: string;
  cluster: boolean;
  zIndex: number;
  stroke: string;
  strokeWidth: number;
})[] {
  return input.pins.map((pin) => {
    if (pin.id !== input.plantId) {
      return {
        ...pin,
        opacity: OTHER_CLUSTER_OPACITY,
        color: OTHER_CLUSTER_COLOR,
        numbered: false,
        tappable: false,
        cluster: true,
        zIndex: 0,
        radius: 24,
        stroke: OTHER_PIN_STROKE,
        strokeWidth: OTHER_PIN_STROKE_DP,
        accessLabel: pin.name,
      };
    }
    const match =
      input.ordered.find(
        (spot) => Math.abs(spot.latitude - pin.latitude) < 1e-7 && Math.abs(spot.longitude - pin.longitude) < 1e-7,
      ) ?? input.ordered[0];
    const selected = Boolean(input.selected && match && match.number === input.selected);
    return {
      ...pin,
      number: match?.number ?? pin.number,
      opacity: input.selected && !selected ? NUMBERED_SPOT_OPACITY : 1,
      color: theme.colors.terracotta,
      numbered: true,
      tappable: true,
      cluster: false,
      zIndex: 2,
      radius: (selected ? SELECTED_SPOT_DP : SPOT_PIN_DP) / 2,
      stroke: "#FFFFFF",
      strokeWidth: SPOT_BORDER_DP,
      accessLabel: match ? spotPinAccessLabel(input.plantName, match, input.fromClubhouse) : pin.name,
    };
  });
}
