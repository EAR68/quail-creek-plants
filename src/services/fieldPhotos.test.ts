import { describe, expect, it } from "vitest";

import { deleteFieldPhoto, uploadFieldPhoto } from "@/services/fieldPhotos";
import { flushPending } from "@/services/fieldQueueFlush";
import type { FieldQueueItem } from "@/services/fieldQueue";

/**
 * Captured from staging Storage. The HTTP status is 400. The real outcome is
 * statusCode inside the JSON body, as a string.
 */
const STAGING_ALREADY_EXISTS = {
  statusCode: "409",
  error: "Duplicate",
  message: "The resource already exists",
};
const STAGING_ALREADY_GONE = {
  statusCode: "404",
  error: "not_found",
  message: "Object not found",
};

const input = {
  origin: "https://example.test",
  anonKey: "anon",
  accessToken: "token",
  path: "ocotillo/field_aaaa1111-1111-4111-8111-aaaaaaaaaaaa.jpg",
  bytes: new Uint8Array([1, 2, 3]),
};

describe("staging storage status codes", () => {
  it("treats HTTP 400 with statusCode 409 as an upload that is already there", async () => {
    const result = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify(STAGING_ALREADY_EXISTS), { status: 400 }),
    });
    expect(result).toEqual({ ok: true, already: true });
  });

  it("treats a numeric statusCode the same way", async () => {
    const result = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify({ statusCode: 409, message: "The resource already exists" }), { status: 400 }),
    });
    expect(result).toEqual({ ok: true, already: true });
  });

  it("treats HTTP 400 with statusCode 404 as a delete that is already done", async () => {
    const result = await deleteFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify(STAGING_ALREADY_GONE), { status: 400 }),
    });
    expect(result).toEqual({ ok: true });
  });

  it("treats HTTP 400 with statusCode 403 as an expired sign-in, not a permanent failure", async () => {
    const stringBody = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify({ statusCode: "403", error: "Unauthorized", message: "Invalid JWT" }), { status: 400 }),
    });
    const numericBody = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify({ statusCode: 403, message: "Invalid JWT" }), { status: 400 }),
    });
    const http = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response("{}", { status: 403 }),
    });
    expect(stringBody).toEqual({ ok: false, code: "session_expired" });
    expect(numericBody).toEqual({ ok: false, code: "session_expired" });
    expect(http).toEqual({ ok: false, code: "session_expired" });
  });

  it("marks any other storage 400 as a permanent failure, not a connection stop", async () => {
    const result = await uploadFieldPhoto({
      ...input,
      fetcher: async () => new Response(JSON.stringify({ statusCode: "400", message: "Invalid" }), { status: 400 }),
    });
    expect(result).toEqual({ ok: false, code: "save_failed" });
  });
});

describe("a failed photo does not block later field-check edits", () => {
  it("keeps flushing after one photo is rejected for good", async () => {
    const photo: FieldQueueItem = {
      requestId: "photo",
      userId: "u1",
      spotId: "ocotillo-field-aaaaaaaa#photo",
      kind: "add_photo",
      baseLat: 0,
      baseLon: 0,
      lat: 0,
      lon: 0,
      source: null,
      allowFar: false,
      undoOf: null,
      status: "pending",
      updatedAt: 1,
      locationId: "ocotillo-field-aaaaaaaa",
      photoId: "photo",
    };
    const move: FieldQueueItem = {
      requestId: "move",
      userId: "u1",
      spotId: "other-spot",
      kind: "move",
      baseLat: 31.89,
      baseLon: -110.94,
      lat: 31.8902,
      lon: -110.94,
      source: "arrows",
      allowFar: false,
      undoOf: null,
      status: "pending",
      updatedAt: 2,
    };
    const sent: string[] = [];
    const outcome = await flushPending({
      items: [photo, move],
      token: "t",
      refresh: async () => "t",
      send: async (item) => {
        sent.push(item.requestId);
        return item.kind === "add_photo" ? { ok: false, code: "save_failed" } : { ok: true };
      },
    });
    expect(sent).toEqual(["photo", "move"]);
    expect(outcome.stopped).toBeNull();
    expect(outcome.sent).toEqual(["move"]);
    expect(outcome.rejected).toEqual([{ requestId: "photo", code: "save_failed" }]);
  });
});
