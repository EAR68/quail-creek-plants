import { describe, expect, it } from "vitest";

import {
  FIELD_QUEUE_KEY,
  enqueueFieldEdit,
  queueForUser,
  retryFieldEdit,
  undoQueuedEdit,
  type FieldQueueItem,
} from "@/services/fieldQueue";

const user = "admin-1";
const other = "admin-2";

function move(spotId: string, requestId: string, lat = 31.89): FieldQueueItem {
  return {
    requestId,
    userId: user,
    spotId,
    kind: "move",
    baseLat: 31.88,
    baseLon: -110.94,
    lat,
    lon: -110.94,
    source: "arrows",
    allowFar: false,
    undoOf: null,
    status: "pending",
    updatedAt: 1,
  };
}

describe("field check queue", () => {
  it("keeps one edit per spot and does not mix team members", () => {
    const first = enqueueFieldEdit([], move("spot-a", "req-1"));
    const replaced = enqueueFieldEdit(first, move("spot-a", "req-2", 31.9));
    const withOther = enqueueFieldEdit(replaced, { ...move("spot-a", "req-9"), userId: other });
    expect(queueForUser(withOther, user).map((item) => item.requestId)).toEqual(["req-2"]);
    expect(queueForUser(withOther, other).map((item) => item.requestId)).toEqual(["req-9"]);
    expect(FIELD_QUEUE_KEY).not.toBe("quail-creek.staging-catalog.v1");
  });

  it("undoes an unsent move without calling the server", () => {
    const queued = enqueueFieldEdit([], move("spot-a", "req-1"));
    const next = undoQueuedEdit(queued, { userId: user, spotId: "spot-a" });
    expect(next).toEqual([]);
  });

  it("reuses the request id until the pin moves again", () => {
    const item = { ...move("spot-a", "req-1"), status: "failed" as const };
    const again = retryFieldEdit(item, { lat: item.lat, lon: item.lon, now: 50 });
    expect(again.requestId).toBe("req-1");
    expect(again.status).toBe("pending");
    const adjusted = retryFieldEdit(item, { lat: item.lat + 0.001, lon: item.lon, now: 60, nextRequestId: "req-3" });
    expect(adjusted.requestId).toBe("req-3");
    expect(adjusted.baseLat).toBe(item.baseLat);
    expect(adjusted.baseLon).toBe(item.baseLon);
  });
});
