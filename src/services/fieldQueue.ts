export const FIELD_QUEUE_KEY = "quail-creek.field-check-queue.v1";

export type FieldQueueItem = {
  requestId: string;
  userId: string;
  spotId: string;
  kind: "move" | "confirm" | "undo";
  baseLat: number;
  baseLon: number;
  lat: number;
  lon: number;
  source: "drag" | "arrows" | "gps" | null;
  allowFar: boolean;
  undoOf: string | null;
  status: "pending" | "saving" | "failed";
  updatedAt: number;
};

/** One edit per spot for this team member. A newer edit replaces an unsent one. */
export function enqueueFieldEdit(queue: readonly FieldQueueItem[], item: FieldQueueItem): FieldQueueItem[] {
  const rest = queue.filter((entry) => !(entry.userId === item.userId && entry.spotId === item.spotId));
  return [...rest, item];
}

export function queueForUser(queue: readonly FieldQueueItem[], userId: string): FieldQueueItem[] {
  return queue.filter((item) => item.userId === userId);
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
  return {
    ...item,
    requestId: moved ? (input.nextRequestId ?? item.requestId) : item.requestId,
    lat: input.lat,
    lon: input.lon,
    status: "pending",
    updatedAt: input.now,
  };
}
