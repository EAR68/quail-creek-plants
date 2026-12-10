import { describe, expect, it } from "vitest";

import {
  COMMUNITY_LIMIT_M,
  DUPLICATE_RADIUS_M,
  PHOTO_BYTE_LIMIT,
  SIDEWALK_YARD_LABEL,
  addedLocationSave,
  addedToast,
  beyondCommunity,
  canSavePhotos,
  duplicateCardCopy,
  duplicateDialogBody,
  duplicateFromServer,
  duplicatePlaceLabel,
  fieldLocationId,
  fieldPhotoCount,
  fieldPhotoSlotCopy,
  findDuplicate,
  photosWithinCap,
  queuedFieldPhotoCount,
  remainingFieldPhotoSlots,
  fittedPhotoSize,
  photoEncodePlan,
  planUndoAdded,
  rememberRecentPlant,
  retargetPhotos,
  addLocationQueue,
  type NearbySpot,
} from "@/data/addPlantHere";
import { CLUBHOUSE } from "@/data/plantSpots";
import { dropPhotosForFailedAdds } from "@/data/addPlantHere";
import { applyFlush, flushPending, type FieldSendResult } from "@/services/fieldQueueFlush";
import { retryFieldEdit, type FieldQueueItem } from "@/services/fieldQueue";
import { processFieldPhoto } from "@/services/fieldPhotos";

const REQUEST = "3f9a12bc-1111-4111-8111-111111111111";
const PHOTO = "aaaa1111-1111-4111-8111-111111111111";

function spot(id: string, plantId: string, latitude: number, pathName?: string): NearbySpot {
  return { id, plantId, latitude, longitude: -110.941624, pathName: pathName ?? null };
}

describe("duplicate detection", () => {
  it("flags the same plant inside 15 m, including a queued add, and names the road", () => {
    expect(DUPLICATE_RADIUS_M).toBe(15);
    const queued = spot("ocotillo-field-aabbccdd", "ocotillo", 31.892692 + 8 / 111_320, "Desert Bell");
    const hit = findDuplicate({
      plantId: "ocotillo",
      latitude: 31.892692,
      longitude: -110.941624,
      spots: [spot("other-plant-1", "mesquite", 31.892692 + 8 / 111_320, "Calle")],
      queued: [queued],
    });
    expect(hit).not.toBeNull();
    expect(hit?.id).toBe(queued.id);
    expect(hit && hit.meters).toBeLessThanOrEqual(15);
    expect(hit?.exact).toBe(false);
    expect(duplicatePlaceLabel("Ocotillo", hit?.pathName)).toBe("Ocotillo on Desert Bell");
    expect(duplicateCardCopy("Ocotillo", hit!)).not.toContain("Spot");
    expect(duplicateCardCopy("Ocotillo", hit!)).toContain("Ocotillo on Desert Bell");
  });

  it("does not flag 20 m, a different plant at 8 m, or a spot with no road as Spot N", () => {
    const far = findDuplicate({
      plantId: "ocotillo",
      latitude: 31.892692,
      longitude: -110.941624,
      spots: [spot("ocotillo-1", "ocotillo", 31.892692 + 20 / 111_320, "Calle")],
    });
    expect(far).toBeNull();
    const other = findDuplicate({
      plantId: "ocotillo",
      latitude: 31.892692,
      longitude: -110.941624,
      spots: [spot("mesquite-1", "mesquite", 31.892692 + 8 / 111_320)],
    });
    expect(other).toBeNull();
    const unnamed = findDuplicate({
      plantId: "ocotillo",
      latitude: 31.89272,
      longitude: -110.941624,
      spots: [spot("ocotillo-2", "ocotillo", 31.892692)],
    });
    expect(duplicatePlaceLabel("Ocotillo", unnamed?.pathName)).toBe("Ocotillo");
    expect(duplicateCardCopy("Ocotillo", unnamed!)).not.toMatch(/Spot \d/);
  });

  it("treats the exact same coordinate as an overlap, not a soft nearby pin", () => {
    const hit = findDuplicate({
      plantId: "ocotillo",
      latitude: 31.89,
      longitude: -110.941624,
      spots: [spot("ocotillo-1", "ocotillo", 31.89, "Desert Bell")],
    });
    expect(hit?.exact).toBe(true);
    expect(hit?.id).toBe("ocotillo-1");
  });
});

describe("photo processing", () => {
  it("shrinks the long edge to 1200 and does not enlarge a smaller photo", () => {
    expect(fittedPhotoSize(2400, 1600)).toEqual({ width: 1200, height: 800 });
    expect(fittedPhotoSize(800, 1600)).toEqual({ width: 600, height: 1200 });
    expect(fittedPhotoSize(900, 600)).toEqual({ width: 900, height: 600 });
  });

  it("re-encodes JPEG without EXIF and retries quality when the file is over 1.5 MB", async () => {
    const calls: { compress: number; format: string; width: number }[] = [];
    const result = await processFieldPhoto({
      uri: "file://original.jpg",
      width: 3000,
      height: 2000,
      byteSize: async (uri) => (uri.includes("q08") ? PHOTO_BYTE_LIMIT + 1 : 400_000),
      manipulate: async (_uri, actions, save) => {
        calls.push({ compress: save.compress, format: save.format, width: actions[0]?.resize.width ?? 0 });
        const uri = save.compress === 0.8 ? "file://out-q08.jpg" : "file://out-q06.jpg";
        return { uri, width: actions[0]?.resize.width ?? 0, height: actions[0]?.resize.height ?? 0 };
      },
    });
    expect(calls).toEqual([
      { compress: 0.8, format: "jpeg", width: 1200 },
      { compress: 0.6, format: "jpeg", width: 1200 },
    ]);
    expect(result.exif).toBeNull();
    expect(result.uri).toBe("file://out-q06.jpg");
    expect(JSON.stringify(calls)).not.toContain("exif");
    expect(photoEncodePlan(3000, 2000, PHOTO_BYTE_LIMIT + 1)).toHaveLength(2);
    expect(photoEncodePlan(3000, 2000, 400_000)).toHaveLength(1);
  });
});

describe("private yard save state", () => {
  it("approves a public spot immediately and keeps a yard pending until the owner said OK", () => {
    expect(addedLocationSave({ privateYard: false, ownerOk: false })).toEqual({
      status: "approved",
      privateYard: false,
      ownerOk: false,
      publicNote: null,
      pending: false,
    });
    expect(addedLocationSave({ privateYard: false, ownerOk: true }).status).toBe("approved");
    const pending = addedLocationSave({ privateYard: true, ownerOk: false });
    expect(pending).toMatchObject({ status: "pending", privateYard: true, ownerOk: false, publicNote: SIDEWALK_YARD_LABEL, pending: true });
    const approved = addedLocationSave({ privateYard: true, ownerOk: true });
    expect(approved).toMatchObject({ status: "approved", privateYard: true, ownerOk: true, publicNote: SIDEWALK_YARD_LABEL, pending: false });
    expect(addedToast({ plant: "Ocotillo", photos: 2, pending: true, queued: false, privateYard: true, ownerOk: false })).toBe(
      "Saved as pending. Hidden until the owner says OK.",
    );
    expect(addedToast({ plant: "Ocotillo", photos: 2, pending: false, queued: false, privateYard: true, ownerOk: true })).toBe(
      "Saved. Hidden from residents until yard spots are turned on.",
    );
    expect(addedToast({ plant: "Ocotillo", photos: 2, pending: false, queued: false })).toBe(
      "New Ocotillo spot added with 2 photos.",
    );
  });
});

describe("undo and offline retry", () => {
  const location = addLocationQueue({
    userId: "admin",
    plantId: "ocotillo",
    plantName: "Ocotillo",
    requestId: REQUEST,
    latitude: 31.89,
    longitude: -110.94,
    source: "gps",
    accuracyM: 6,
    privateYard: false,
    ownerOk: false,
    allowNearby: false,
    photos: [{ photoId: PHOTO, localPath: "file://field-photos/a.jpg", caption: "Ocotillo: a photo from this spot" }],
    now: 10,
  });

  it("creates the location before its photos and a retry keeps the same request id", () => {
    expect(location.map((item) => item.kind)).toEqual(["add_location", "add_photo"]);
    expect(location[0]?.spotId).toBe(fieldLocationId("ocotillo", REQUEST));
    expect(location[0]?.requestId).toBe(REQUEST);
    const moved = retryFieldEdit(location[0]!, { lat: 31.8901, lon: -110.94, now: 20, nextRequestId: "ffffffff-ffff-4fff-8fff-ffffffffffff" });
    expect(moved.requestId).toBe(REQUEST);
    expect(moved.lat).toBe(31.8901);
    expect(canSavePhotos(0)).toBe(false);
    expect(canSavePhotos(1)).toBe(true);
    expect(canSavePhotos(5)).toBe(true);
  });

  it("retries only the photos after the pin was created, so a second flush cannot add another pin", async () => {
    const sent: string[] = [];
    const send = async (item: FieldQueueItem): Promise<FieldSendResult> => {
      sent.push(item.kind);
      if (item.kind === "add_photo") return { ok: false, code: "could_not_save" };
      return { ok: true, data: { ok: true, location_id: item.spotId } };
    };
    const first = await flushPending({ items: location, token: "t", refresh: async () => "t", send });
    expect(sent).toEqual(["add_location", "add_photo"]);
    expect(first.stopped).toBe("could_not_save");
    expect(first.sent).toEqual([REQUEST]);
    const remaining = applyFlush(location, first);
    expect(remaining.map((item) => item.kind)).toEqual(["add_photo"]);
    sent.length = 0;
    const second = await flushPending({ items: remaining, token: "t", refresh: async () => "t", send });
    expect(sent).toEqual(["add_photo"]);
    expect(second.sent).toEqual([]);
    expect(second.stopped).toBe("could_not_save");
  });

  it("drops photos when the pin is rejected, and undo of a queued add sends nothing", () => {
    const dropped = dropPhotosForFailedAdds(location, [location[0]!.spotId]);
    expect(dropped.queue.map((item) => item.kind)).toEqual(["add_location"]);
    expect(dropped.droppedPaths).toEqual(["file://field-photos/a.jpg"]);
    const undo = planUndoAdded({
      queue: location,
      userId: "admin",
      locationId: location[0]!.spotId,
      now: 30,
      requestId: "bbbb2222-2222-4222-8222-222222222222",
    });
    expect(undo.sendRemove).toBe(false);
    expect(undo.queue).toEqual([]);
    expect(undo.localPaths).toEqual(["file://field-photos/a.jpg"]);
  });

  it("sends one removal after the pin exists, and can point the photos at the nearby spot", () => {
    const photosOnly = location.filter((item) => item.kind === "add_photo");
    const undo = planUndoAdded({
      queue: photosOnly,
      userId: "admin",
      locationId: location[0]!.spotId,
      now: 40,
      requestId: "cccc3333-3333-4333-8333-333333333333",
    });
    expect(undo.sendRemove).toBe(true);
    expect(undo.queue.map((item) => item.kind)).toEqual(["remove_added"]);
    const moved = retargetPhotos({
      queue: location,
      userId: "admin",
      locationId: location[0]!.spotId,
      nearLocationId: "ocotillo-2",
      now: 50,
    });
    expect(moved.queue.map((item) => item.kind)).toEqual(["add_photo"]);
    expect(moved.queue[0]?.locationId).toBe("ocotillo-2");
    expect(moved.queue[0]?.requestId).toBe(PHOTO);
    expect(moved.droppedPaths).toEqual([]);
  });

  it("keeps only as many photos as the nearby spot can still take", () => {
    const moved = retargetPhotos({
      queue: location,
      userId: "admin",
      locationId: location[0]!.spotId,
      nearLocationId: "ocotillo-2",
      now: 50,
      room: 0,
    });
    expect(moved.queue.map((item) => item.kind)).toEqual([]);
    expect(moved.droppedPaths).toEqual(["file://field-photos/a.jpg"]);
  });
});

describe("feature photo slots", () => {
  it("counts field photos only and says how many more are allowed", () => {
    const photos = [
      { file: "ocotillo_1_base.jpg", locationId: "live-oak-1" },
      { file: "ocotillo_2_base.jpg", locationId: "live-oak-1" },
      { file: "field_aaaa.jpg", locationId: "live-oak-1" },
      { file: "field_bbbb.jpg", locationId: "other" },
    ];
    expect(fieldPhotoCount(photos, "live-oak-1")).toBe(1);
    expect(queuedFieldPhotoCount([
      { kind: "add_photo", spotId: "live-oak-1#p", locationId: "live-oak-1", status: "pending" },
      { kind: "add_photo", spotId: "live-oak-1#q", status: "failed" },
      { kind: "move", spotId: "live-oak-1", status: "pending" },
    ], "live-oak-1")).toBe(1);
    expect(remainingFieldPhotoSlots(2)).toBe(3);
    expect(fieldPhotoSlotCopy(3)).toBe("3 more photos allowed.");
    expect(fieldPhotoSlotCopy(1)).toBe("1 more photo allowed.");
    expect(fieldPhotoSlotCopy(0)).toBe("No more photos allowed.");
    const split = photosWithinCap(["a", "b", "c"], 4);
    expect(split.accepted).toEqual(["a"]);
    expect(split.refused).toEqual(["b", "c"]);
    expect(photosWithinCap(["a"], 5).accepted).toEqual([]);
  });
});

describe("server duplicate dialog", () => {
  it("uses the server's meters and the catalog road, not Spot N", () => {
    const named = duplicateFromServer({
      data: { ok: false, code: "possible_duplicate", near_location_id: "ocotillo-2", meters: "8.0" },
      plants: [{
        id: "ocotillo",
        commonName: "Ocotillo",
        locations: [{ id: "ocotillo-2", pathName: "Desert Bell" }],
      }],
    });
    expect(duplicateDialogBody(named.plant, named.hit)).toBe(
      "Ocotillo on Desert Bell already has a spot about 8 m from this pin.",
    );
    expect(duplicateDialogBody(named.plant, named.hit)).not.toMatch(/Spot \d/);
    const unnamed = duplicateFromServer({
      data: { near_location_id: "ocotillo-1", meters: 8 },
      plants: [{ id: "ocotillo", commonName: "Ocotillo", locations: [{ id: "ocotillo-1" }] }],
    });
    expect(duplicateDialogBody(unnamed.plant, unnamed.hit)).toBe(
      "Ocotillo already has a spot about 8 m from this pin.",
    );
  });
});

describe("community guard copy", () => {
  it("rejects a pin more than 5 km from the clubhouse", () => {
    expect(COMMUNITY_LIMIT_M).toBe(5_000);
    expect(beyondCommunity(CLUBHOUSE)).toBe(false);
    expect(beyondCommunity({ latitude: CLUBHOUSE.latitude + 0.05, longitude: CLUBHOUSE.longitude })).toBe(true);
    expect(beyondCommunity({ latitude: CLUBHOUSE.latitude + 0.01, longitude: CLUBHOUSE.longitude })).toBe(false);
  });
});

describe("recent plants", () => {
  it("keeps the last five for this admin, newest first", () => {
    let store = rememberRecentPlant({}, "eric", "ocotillo");
    for (const id of ["mesquite", "palo-verde", "barrel", "agave", "yucca"]) {
      store = rememberRecentPlant(store, "eric", id);
    }
    expect(store.eric).toEqual(["yucca", "agave", "barrel", "palo-verde", "mesquite"]);
    store = rememberRecentPlant(store, "pat", "ocotillo");
    expect(store.pat).toEqual(["ocotillo"]);
    expect(store.eric?.[0]).toBe("yucca");
  });
});
