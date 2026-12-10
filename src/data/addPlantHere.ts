import { distanceMeters, type LatLon } from "@/data/distance";
import { CLUBHOUSE } from "@/data/plantSpots";
import type { FieldQueueItem } from "@/services/fieldQueue";

/** Same-plant pins closer than this are treated as one shrub. Fixed, not tied to GPS accuracy. */
export const DUPLICATE_RADIUS_M = 15;
/** A new pin must sit inside this distance of the clubhouse. */
export const COMMUNITY_LIMIT_M = 5_000;
export const PHOTO_MIN = 1;
export const PHOTO_MAX = 5;
export const PHOTO_LONG_EDGE = 1_200;
export const PHOTO_JPEG_QUALITY = 0.8;
export const PHOTO_JPEG_RETRY_QUALITY = 0.6;
export const PHOTO_BYTE_LIMIT = 1_500_000;
export const RECENT_PLANT_LIMIT = 5;
export const RECENT_PLANTS_KEY = "quail-creek.field-add-recent.v1";
export const ADD_UNDO_MS = 10_000;

/** Stored on a private-yard spot so the sidewalk label travels with the row. */
export const SIDEWALK_YARD_LABEL = "View from sidewalk—private property";

export const TOO_FAR_TITLE = "Too far from Quail Creek";
export const TOO_FAR_BODY =
  "This spot is more than 5 km from the clubhouse. Move the pin closer, or use your current location.";
export const PENDING_SAVE_TOAST = "Saved as pending. Hidden until the owner says OK.";
export const YARD_SAVED_TOAST = "Saved. Hidden from residents until yard spots are turned on.";
export const YARD_PENDING_TOAST = PENDING_SAVE_TOAST;
export const OWNER_OK_HINT = "Without the owner's OK, this spot saves as pending and stays hidden until it's approved.";
export const YARD_PHOTO_REMINDER = "Photograph only the plant. No people or house numbers.";
export const PUBLIC_PHOTO_REMINDER = "Keep people, house numbers and license plates out of the photo.";
export const YARD_TOGGLE_LABEL = "Private yard, visible from the sidewalk";
export const OWNER_OK_LABEL = "Owner said OK";

export type PinSource = "drag" | "arrows" | "gps";

export type NearbySpot = {
  id: string;
  plantId: string;
  latitude: number;
  longitude: number;
  pathName?: string | null;
};

export type DuplicateHit = {
  id: string;
  meters: number;
  pathName: string | null;
  /** Rounded coordinates match. The server refuses this as same_plant_overlap. */
  exact: boolean;
};

export function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function beyondCommunity(point: LatLon, clubhouse: LatLon = CLUBHOUSE): boolean {
  return distanceMeters(point, clubhouse) > COMMUNITY_LIMIT_M;
}

/**
 * Nearest same-plant spot inside 15 m, counting the catalog and this phone's
 * queued adds. A different plant is never a duplicate. Exact coordinates are
 * flagged separately so the dialog can hide "save new".
 */
export function findDuplicate(input: {
  plantId: string;
  latitude: number;
  longitude: number;
  spots: readonly NearbySpot[];
  queued?: readonly NearbySpot[];
  radiusM?: number;
}): DuplicateHit | null {
  const radius = input.radiusM ?? DUPLICATE_RADIUS_M;
  const here = { latitude: round6(input.latitude), longitude: round6(input.longitude) };
  let best: DuplicateHit | null = null;
  for (const spot of [...input.spots, ...(input.queued ?? [])]) {
    if (spot.plantId !== input.plantId) continue;
    const meters = distanceMeters(here, { latitude: spot.latitude, longitude: spot.longitude });
    const exact = round6(spot.latitude) === here.latitude && round6(spot.longitude) === here.longitude;
    if (!exact && meters > radius) continue;
    if (best && !exact && (best.exact || best.meters <= meters)) continue;
    best = { id: spot.id, meters, pathName: spot.pathName?.trim() || null, exact };
    if (exact) break;
  }
  return best;
}

/** "{Plant} on {Road}". A spot with no road is named by the plant alone. */
export function duplicatePlaceLabel(plant: string, road: string | null | undefined): string {
  const name = plant.trim() || "This plant";
  const path = road?.trim();
  return path ? `${name} on ${path}` : name;
}

export function duplicateCardCopy(plant: string, hit: DuplicateHit): string {
  const place = duplicatePlaceLabel(plant, hit.pathName);
  const meters = Math.max(0, Math.round(hit.meters));
  if (hit.exact) return `${place} is already at this pin.`;
  return `${place} is about ${meters} m from this pin.`;
}

export function duplicateDialogBody(plant: string, hit: DuplicateHit): string {
  const place = duplicatePlaceLabel(plant, hit.pathName);
  if (hit.exact) return "That spot already has this plant.";
  const meters = Math.max(0, Math.round(hit.meters));
  return `${place} already has a spot about ${meters} m from this pin.`;
}

export function fieldLocationId(plantId: string, requestId: string): string {
  const prefix = requestId.replace(/-/g, "").slice(0, 8).toLowerCase();
  return `${plantId}-field-${prefix}`;
}

export function isFieldLocationId(plantId: string, locationId: string, requestId: string): boolean {
  return locationId === fieldLocationId(plantId, requestId);
}

export function fieldPhotoFile(photoId: string): string {
  return `field_${photoId}.jpg`;
}

export function fieldPhotoPath(plantId: string, photoId: string): string {
  return `${plantId}/${fieldPhotoFile(photoId)}`;
}

export function photoCaption(commonName: string): string {
  const name = commonName.trim() || "Plant";
  return `${name}: a photo from this spot`;
}

/** Long edge 1200 px, never enlarge. */
export function fittedPhotoSize(width: number, height: number, longEdge = PHOTO_LONG_EDGE): { width: number; height: number } {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const long = Math.max(safeWidth, safeHeight);
  if (long <= longEdge) return { width: safeWidth, height: safeHeight };
  const scale = longEdge / long;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

export type PhotoEncodeStep = { width: number; height: number; compress: number; format: "jpeg" };

/** First pass at quality 0.8. A file over 1.5 MB is encoded once more at 0.6. */
export function photoEncodePlan(width: number, height: number, bytesAfterFirst: number): PhotoEncodeStep[] {
  const size = fittedPhotoSize(width, height);
  const first: PhotoEncodeStep = { ...size, compress: PHOTO_JPEG_QUALITY, format: "jpeg" };
  if (bytesAfterFirst > PHOTO_BYTE_LIMIT) {
    return [first, { ...size, compress: PHOTO_JPEG_RETRY_QUALITY, format: "jpeg" }];
  }
  return [first];
}

export type AddedSaveState = {
  status: "approved" | "pending";
  privateYard: boolean;
  ownerOk: boolean;
  publicNote: string | null;
  pending: boolean;
};

/**
 * A public spot is approved immediately. A yard spot is approved only when
 * the owner said OK; otherwise it stays pending and hidden.
 */
export function addedLocationSave(input: { privateYard: boolean; ownerOk: boolean }): AddedSaveState {
  if (!input.privateYard) {
    return { status: "approved", privateYard: false, ownerOk: false, publicNote: null, pending: false };
  }
  const ownerOk = input.ownerOk === true;
  return {
    status: ownerOk ? "approved" : "pending",
    privateYard: true,
    ownerOk,
    publicNote: SIDEWALK_YARD_LABEL,
    pending: !ownerOk,
  };
}

export function addedToast(input: {
  plant: string;
  photos: number;
  pending: boolean;
  queued: boolean;
  privateYard?: boolean;
  ownerOk?: boolean;
}): string {
  const name = input.plant.trim() || "plant";
  if (input.queued) return `New ${name} spot will save when you're online.`;
  if (input.privateYard && input.ownerOk) return YARD_SAVED_TOAST;
  if (input.privateYard || input.pending) return YARD_PENDING_TOAST;
  const word = input.photos === 1 ? "photo" : "photos";
  return `New ${name} spot added with ${input.photos} ${word}.`;
}

export type CatalogSpotRef = { id?: string; pathName?: string | null };

/** The server's soft duplicate, named from the catalog the phone already has. */
export function duplicateFromServer(input: {
  data: unknown;
  plants: readonly { id: string; commonName: string; locations: readonly CatalogSpotRef[] }[];
}): { plant: string; hit: DuplicateHit } {
  const record = input.data && typeof input.data === "object" ? (input.data as Record<string, unknown>) : {};
  const id = typeof record.near_location_id === "string" ? record.near_location_id : "";
  const raw = record.meters;
  const meters = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  let plant = "";
  let pathName: string | null = null;
  for (const item of input.plants) {
    const spot = item.locations.find((location) => location.id === id);
    if (!spot) continue;
    plant = item.commonName;
    pathName = spot.pathName?.trim() || null;
    break;
  }
  return {
    plant: plant || "This plant",
    hit: { id, meters: Number.isFinite(meters) ? meters : 0, pathName, exact: false },
  };
}

export type OwnYardSpot = {
  locationId: string;
  plantId: string;
  latitude: number;
  longitude: number;
  status: string;
  pathName: string | null;
};

/** Rows from admin_my_added_locations. Pending and owner-OK yards only. */
export function parseOwnYardSpots(data: unknown): OwnYardSpot[] {
  const rows = Array.isArray(data) ? data : [];
  const spots: OwnYardSpot[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const locationId = typeof record.location_id === "string" ? record.location_id : "";
    const plantId = typeof record.plant_id === "string" ? record.plant_id : "";
    const latitude = typeof record.lat === "number" ? record.lat : Number(record.lat);
    const longitude = typeof record.lon === "number" ? record.lon : Number(record.lon);
    if (!locationId || !plantId || !Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
    if (record.private_yard !== true) continue;
    const path = typeof record.path_name === "string" ? record.path_name.trim() : "";
    spots.push({
      locationId,
      plantId,
      latitude,
      longitude,
      status: record.status === "pending" ? "pending" : "approved",
      pathName: path || null,
    });
  }
  return spots;
}

export function yardSpotChip(status: string): "Pending" | "Hidden" {
  return status === "pending" ? "Pending" : "Hidden";
}

export function tooFarQueueCopy(): string {
  return `${TOO_FAR_TITLE}. ${TOO_FAR_BODY}`;
}

export function rememberRecentPlant(
  store: Readonly<Record<string, readonly string[]>>,
  userId: string,
  plantId: string,
): Record<string, string[]> {
  const previous = store[userId] ?? [];
  const next = [plantId, ...previous.filter((id) => id !== plantId)].slice(0, RECENT_PLANT_LIMIT);
  const copy: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(store)) copy[key] = [...value];
  copy[userId] = next;
  return copy;
}

export function recentPlantIds(store: Readonly<Record<string, readonly string[]>> | null, userId: string | null): string[] {
  if (!store || !userId) return [];
  return [...(store[userId] ?? [])].slice(0, RECENT_PLANT_LIMIT);
}

export type AddPhotoDraft = {
  photoId: string;
  localPath: string;
  caption: string;
};

export function addLocationQueue(input: {
  userId: string;
  plantId: string;
  plantName: string;
  requestId: string;
  latitude: number;
  longitude: number;
  source: PinSource;
  accuracyM: number | null;
  privateYard: boolean;
  ownerOk: boolean;
  allowNearby: boolean;
  photos: readonly AddPhotoDraft[];
  now: number;
  /** Photos attach to this spot instead of creating a pin. */
  existingLocationId?: string | null;
}): FieldQueueItem[] {
  const locationId = input.existingLocationId || fieldLocationId(input.plantId, input.requestId);
  const photos = input.photos.map((photo, index) => photoQueueItem({
    userId: input.userId,
    plantId: input.plantId,
    locationId,
    photo,
    now: input.now + index + 1,
  }));
  if (input.existingLocationId) return photos;
  const location: FieldQueueItem = {
    requestId: input.requestId,
    userId: input.userId,
    spotId: locationId,
    kind: "add_location",
    baseLat: input.latitude,
    baseLon: input.longitude,
    lat: input.latitude,
    lon: input.longitude,
    source: input.source,
    allowFar: false,
    undoOf: null,
    status: "pending",
    updatedAt: input.now,
    plantId: input.plantId,
    plantName: input.plantName,
    accuracyM: input.accuracyM,
    allowNearby: input.allowNearby,
    privateYard: input.privateYard,
    ownerOk: input.ownerOk,
  };
  return [location, ...photos];
}

export function photoQueueItem(input: {
  userId: string;
  plantId: string;
  locationId: string;
  photo: AddPhotoDraft;
  now: number;
  requestId?: string;
}): FieldQueueItem {
  const requestId = input.requestId ?? input.photo.photoId;
  return {
    requestId,
    userId: input.userId,
    spotId: `${input.locationId}#${input.photo.photoId}`,
    kind: "add_photo",
    baseLat: 0,
    baseLon: 0,
    lat: 0,
    lon: 0,
    source: null,
    allowFar: false,
    undoOf: null,
    status: "pending",
    updatedAt: input.now,
    plantId: input.plantId,
    locationId: input.locationId,
    photoId: input.photo.photoId,
    localPath: input.photo.localPath,
    caption: input.photo.caption,
  };
}

export function locationIdOfPhoto(item: Pick<FieldQueueItem, "spotId" | "locationId">): string {
  if (item.locationId) return item.locationId;
  return item.spotId.split("#")[0] ?? item.spotId;
}

/**
 * A failed new pin drops its photos, so a retry cannot create a second pin
 * and cannot upload pictures for a spot that was never saved.
 */
export function dropPhotosForFailedAdds(
  queue: readonly FieldQueueItem[],
  failedLocationIds: readonly string[],
): { queue: FieldQueueItem[]; droppedPaths: string[] } {
  const failed = new Set(failedLocationIds);
  const droppedPaths: string[] = [];
  const next = queue.filter((item) => {
    if (item.kind !== "add_photo") return true;
    const locationId = locationIdOfPhoto(item);
    if (!failed.has(locationId)) return true;
    if (item.localPath) droppedPaths.push(item.localPath);
    return false;
  });
  return { queue: [...next], droppedPaths };
}

/**
 * Undo before the pin is sent removes the queue rows and local files.
 * Undo after the pin exists sends one removal and drops photos still waiting.
 */
export function planUndoAdded(input: {
  queue: readonly FieldQueueItem[];
  userId: string;
  locationId: string;
  now: number;
  requestId: string;
}): { queue: FieldQueueItem[]; sendRemove: boolean; localPaths: string[] } {
  const localPaths: string[] = [];
  let locationPending = false;
  const rest = input.queue.filter((item) => {
    if (item.userId !== input.userId) return true;
    const ownsLocation = item.kind === "add_location" && item.spotId === input.locationId;
    const ownsPhoto = item.kind === "add_photo" && locationIdOfPhoto(item) === input.locationId;
    if (!ownsLocation && !ownsPhoto) return true;
    if (item.localPath) localPaths.push(item.localPath);
    if (ownsLocation && item.status !== "saving") locationPending = true;
    return false;
  });
  if (locationPending) return { queue: rest, sendRemove: false, localPaths };
  const removal: FieldQueueItem = {
    requestId: input.requestId,
    userId: input.userId,
    spotId: input.locationId,
    kind: "remove_added",
    baseLat: 0,
    baseLon: 0,
    lat: 0,
    lon: 0,
    source: null,
    allowFar: false,
    undoOf: null,
    status: "pending",
    updatedAt: input.now,
  };
  return { queue: [...rest, removal], sendRemove: true, localPaths };
}

/** Point queued photos at an existing spot and drop the new pin. */
export function retargetPhotos(input: {
  queue: readonly FieldQueueItem[];
  userId: string;
  locationId: string;
  nearLocationId: string;
  now: number;
  /** How many of the queued photos the existing spot can still take. */
  room?: number;
}): { queue: FieldQueueItem[]; localPaths: string[]; droppedPaths: string[] } {
  const localPaths: string[] = [];
  const droppedPaths: string[] = [];
  const photos: FieldQueueItem[] = [];
  const rest = input.queue.filter((item) => {
    if (item.userId !== input.userId) return true;
    if (item.kind === "add_location" && item.spotId === input.locationId) {
      if (item.localPath) localPaths.push(item.localPath);
      return false;
    }
    if (item.kind === "add_photo" && locationIdOfPhoto(item) === input.locationId) {
      photos.push(item);
      return false;
    }
    return true;
  });
  const kept = input.room == null ? photos : photos.slice(0, Math.max(0, input.room));
  for (const item of photos.slice(kept.length)) {
    if (item.localPath) droppedPaths.push(item.localPath);
  }
  const moved = kept.map((item, index) => photoQueueItem({
    userId: input.userId,
    plantId: item.plantId ?? "",
    locationId: input.nearLocationId,
    photo: {
      photoId: item.photoId ?? item.requestId,
      localPath: item.localPath ?? "",
      caption: item.caption ?? "",
    },
    now: input.now + index,
    requestId: item.requestId,
  }));
  return { queue: [...rest, ...moved], localPaths, droppedPaths };
}

export function queuedAddsForPlant(items: readonly FieldQueueItem[], plantId: string): NearbySpot[] {
  return items
    .filter((item) => item.kind === "add_location" && item.plantId === plantId && item.status !== "failed")
    .map((item) => ({
      id: item.spotId,
      plantId,
      latitude: item.lat,
      longitude: item.lon,
      pathName: null,
    }));
}

export function spotCountLabel(count: number): string {
  const word = count === 1 ? "spot" : "spots";
  return `📍 ${count} ${word} on the map`;
}

export function canSavePhotos(count: number): boolean {
  return count >= PHOTO_MIN && count <= PHOTO_MAX;
}

/** Photos this feature already attached. Catalog files do not count. */
export function fieldPhotoCount(
  photos: readonly { file?: string; locationId?: string }[],
  locationId: string,
): number {
  return photos.filter((photo) => photo.locationId === locationId && (photo.file ?? "").startsWith("field_")).length;
}

export function queuedFieldPhotoCount(items: readonly { kind: string; locationId?: string; spotId: string; status: string }[], locationId: string): number {
  return items.filter((item) => {
    if (item.kind !== "add_photo" || item.status === "failed") return false;
    const id = item.locationId ?? item.spotId.split("#")[0];
    return id === locationId;
  }).length;
}

export function remainingFieldPhotoSlots(used: number): number {
  return Math.max(0, PHOTO_MAX - used);
}

/** "3 more photos allowed", or "No more photos allowed." when the spot is full. */
export function fieldPhotoSlotCopy(remaining: number): string {
  if (remaining <= 0) return "No more photos allowed.";
  if (remaining === 1) return "1 more photo allowed.";
  return `${remaining} more photos allowed.`;
}

/** Keeps only as many new photos as the spot can still take. */
export function photosWithinCap<T>(photos: readonly T[], used: number): { accepted: T[]; refused: T[] } {
  const room = remainingFieldPhotoSlots(used);
  return { accepted: photos.slice(0, room), refused: photos.slice(room) };
}
