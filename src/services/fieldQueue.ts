export const FIELD_QUEUE_KEY = "quail-creek.field-check-queue.v1";

export type FieldQueueKind = "move" | "confirm" | "undo" | "add_location" | "add_photo" | "remove_added" | "delete_files";

export type FieldQueueItem = {
  requestId: string;
  userId: string;
  spotId: string;
  kind: FieldQueueKind;
  baseLat: number;
  baseLon: number;
  lat: number;
  lon: number;
  source: "drag" | "arrows" | "gps" | null;
  allowFar: boolean;
  undoOf: string | null;
  status: "pending" | "saving" | "failed";
  updatedAt: number;
  /** Plant for an add. Absent on a move, confirm, or undo. */
  plantId?: string;
  plantName?: string;
  accuracyM?: number | null;
  allowNearby?: boolean;
  privateYard?: boolean;
  ownerOk?: boolean;
  /** Set on add_photo. The spot the file is attached to. */
  locationId?: string;
  photoId?: string;
  localPath?: string;
  caption?: string;
  /** Storage paths still to delete after a removal, "plant/file.jpg". */
  files?: string[];
  /** Soft duplicate from the server, kept so the panel can offer the three choices. */
  nearLocationId?: string;
  failureCode?: string;
};

/** One edit per spot for this team member. A newer edit replaces an unsent one. */
export function enqueueFieldEdit(queue: readonly FieldQueueItem[], item: FieldQueueItem): FieldQueueItem[] {
  const rest = queue.filter((entry) => !(entry.userId === item.userId && entry.spotId === item.spotId));
  return [...rest, item];
}

export function queueForUser(queue: readonly FieldQueueItem[], userId: string): FieldQueueItem[] {
  return queue.filter((item) => item.userId === userId);
}

/**
 * Pending edits that are safe to send. Photos wait while their new pin is
 * still queued or failed, so a retry cannot upload against a pin that was
 * never created, and a duplicate can still offer those photos to the admin.
 */
export function pendingFieldEdits(queue: readonly FieldQueueItem[], userId: string): FieldQueueItem[] {
  const blocked = new Set(
    queue
      .filter((item) => item.userId === userId && item.kind === "add_location" && item.status === "failed")
      .map((item) => item.spotId),
  );
  return queue.filter((item) => {
    if (item.userId !== userId || item.status !== "pending") return false;
    if (item.kind !== "add_photo") return true;
    const locationId = item.locationId ?? item.spotId.split("#")[0] ?? "";
    return !blocked.has(locationId);
  });
}

/** A move that has not reached the server is removed. Nothing is sent. */
export function undoQueuedEdit(
  queue: readonly FieldQueueItem[],
  input: { userId: string; spotId: string },
): FieldQueueItem[] {
  return queue.filter((item) => !(item.userId === input.userId && item.spotId === input.spotId && item.status !== "saving"));
}

export function retryFieldEdit(
  item: FieldQueueItem,
  input: { lat: number; lon: number; now: number; nextRequestId?: string },
): FieldQueueItem {
  const moved = item.lat !== input.lat || item.lon !== input.lon;
  // An add's location id is derived from its request id. A retry keeps that id
  // so the server replays the same pin instead of creating a second one.
  const keepRequest = item.kind === "add_location" || item.kind === "add_photo" || item.kind === "remove_added";
  return {
    ...item,
    requestId: moved && !keepRequest ? (input.nextRequestId ?? item.requestId) : item.requestId,
    lat: input.lat,
    lon: input.lon,
    status: "pending",
    updatedAt: input.now,
  };
}
