import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FieldQueueItem } from "@/services/fieldQueue";

const env = vi.hoisted(() => ({ store: new Map<string, string>() }));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: (key: string) => Promise.resolve(env.store.get(key) ?? null),
    setItem: (key: string, value: string) => {
      env.store.set(key, value);
      return Promise.resolve();
    },
  },
}));

import { FIELD_QUEUE_KEY } from "@/services/fieldQueue";
import { flushPending, runFieldQueueFlush, setFieldCheckOpen } from "@/services/fieldQueueFlush";
import { baseFor, readSpotBases } from "@/services/spotBases";

const item = (requestId: string, spotId: string, userId = "u1", status: FieldQueueItem["status"] = "pending"): FieldQueueItem => ({
  requestId, userId, spotId, kind: "move", baseLat: 31.89, baseLon: -110.94, lat: 31.8901, lon: -110.94,
  source: "arrows", allowFar: false, undoOf: null, status, updatedAt: 1,
});

describe("flushPending", () => {
  it("sends in queue order and stops at the first connection failure so later edits keep their order", async () => {
    const sent: string[] = [];
    const result = await flushPending({
      items: [item("a", "s1"), item("b", "s2"), item("c", "s3")],
      token: "t",
      refresh: async () => "t",
      send: async (entry) => {
        sent.push(entry.requestId);
        return entry.requestId === "b" ? { ok: false, code: "could_not_save" } : { ok: true };
      },
    });
    expect(sent).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: ["a"], rejected: [], stopped: "could_not_save" });
  });

  it("marks a spot that changed on the server as failed and keeps going", async () => {
    const result = await flushPending({
      items: [item("a", "s1"), item("b", "s2")],
      token: "t",
      refresh: async () => "t",
      send: async (entry) => (entry.requestId === "a" ? { ok: false, code: "spot_changed" } : { ok: true }),
    });
    expect(result).toEqual({ sent: ["b"], rejected: [{ requestId: "a", code: "spot_changed" }], stopped: null });
  });

  it("retries once with a refreshed token on request_mismatch", async () => {
    const tokens: string[] = [];
    const result = await flushPending({
      items: [item("a", "s1")],
      token: "old",
      refresh: async () => "new",
      send: async (_entry, token) => {
        tokens.push(token);
        return token === "old" ? { ok: false, code: "request_mismatch" } : { ok: true };
      },
    });
    expect(tokens).toEqual(["old", "new"]);
    expect(result.sent).toEqual(["a"]);
  });

  it("refreshes once on an expired token and retries, and leaves the edit pending when refresh fails", async () => {
    const tokens: string[] = [];
    const refreshed = await flushPending({
      items: [item("a", "s1")],
      token: "old",
      refresh: async () => "new",
      send: async (_entry, token) => {
        tokens.push(token);
        return token === "old" ? { ok: false, code: "session_expired" } : { ok: true };
      },
    });
    expect(tokens).toEqual(["old", "new"]);
    expect(refreshed.sent).toEqual(["a"]);
    expect(refreshed.rejected).toEqual([]);
    expect(refreshed.stopped).toBeNull();

    const stalled = await flushPending({
      items: [item("a", "s1")],
      token: "old",
      refresh: async () => null,
      send: async () => ({ ok: false, code: "session_expired" }),
    });
    expect(stalled.sent).toEqual([]);
    expect(stalled.rejected).toEqual([]);
    expect(stalled.stopped).toBe("session_expired");
  });
});

describe("runFieldQueueFlush (app start / foreground)", () => {
  beforeEach(() => {
    env.store.clear();
    setFieldCheckOpen(false);
  });

  it("sends only this admin's pending edits, in order, and saves what is left", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([item("a", "s1"), item("x", "s9", "other"), item("b", "s2"), item("f", "s3", "u1", "failed")]));
    const sent: string[] = [];
    const result = await runFieldQueueFlush({
      userId: "u1",
      accessToken: "t",
      refresh: async () => "t",
      send: async (entry) => {
        sent.push(entry.requestId);
        return { ok: true };
      },
    });
    expect(sent).toEqual(["a", "b"]);
    expect(result?.sent).toEqual(["a", "b"]);
    const left = JSON.parse(env.store.get(FIELD_QUEUE_KEY) ?? "[]") as FieldQueueItem[];
    expect(left.map((entry) => entry.requestId)).toEqual(["x", "f"]);
  });

  it("leaves the queue to field check while it is open", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([item("a", "s1")]));
    setFieldCheckOpen(true);
    const send = vi.fn(async () => ({ ok: true as const }));
    expect(await runFieldQueueFlush({ userId: "u1", accessToken: "t", refresh: async () => "t", send })).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it("does nothing without a session token", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([item("a", "s1")]));
    const send = vi.fn(async () => ({ ok: true as const }));
    await runFieldQueueFlush({ userId: "u1", accessToken: null, refresh: async () => null, send });
    expect(send).not.toHaveBeenCalled();
  });

  it("marks a server-rejected edit failed instead of resending it forever", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([item("a", "s1")]));
    await runFieldQueueFlush({ userId: "u1", accessToken: "t", refresh: async () => "t", send: async () => ({ ok: false, code: "spot_changed" }) });
    const left = JSON.parse(env.store.get(FIELD_QUEUE_KEY) ?? "[]") as FieldQueueItem[];
    expect(left).toMatchObject([{ requestId: "a", status: "failed" }]);
  });

  it("VC49-03: a background flush keeps the server's new position as that spot's base", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([item("a", "s1")]));
    await runFieldQueueFlush({
      userId: "u1", accessToken: "t", refresh: async () => "t",
      send: async () => ({ ok: true, data: { ok: true, lat: 31.8901, lon: -110.94, revision: 9 } }),
    });
    const bases = await readSpotBases();
    expect(bases.s1).toMatchObject({ latitude: 31.8901, longitude: -110.94, revision: 9 });
    expect(baseFor(bases, "s1", { latitude: 31.89, longitude: -110.94 })).toEqual({ latitude: 31.8901, longitude: -110.94 });
    expect(baseFor(bases, "s1", { latitude: 31.8955, longitude: -110.95 })).toEqual({ latitude: 31.8955, longitude: -110.95 });
  });
});
