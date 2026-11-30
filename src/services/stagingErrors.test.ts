import { describe, expect, it } from "vitest";

import { callAdminRpc } from "@/services/adminRpc";
import { flushPending, saveFailureKind } from "@/services/fieldQueueFlush";
import type { FieldQueueItem } from "@/services/fieldQueue";
import captured from "@/services/fixtures/stagingAdminErrors.json";

type Captured = { rpc: string; status: number; body: unknown };
const responses = captured.responses as Record<string, Captured>;

async function replay(name: string) {
  const answer = responses[name];
  return callAdminRpc({
    origin: "https://staging.example",
    anonKey: "anon",
    accessToken: "token",
    name: answer.rpc,
    body: {},
    fetcher: (async () =>
      new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } })) as typeof fetch,
  });
}

describe("VC49-02: real staging answers (captured from qcw-staging)", () => {
  it("the capture really has spot_not_found and nothing_to_undo as P0002 on HTTP 500", () => {
    for (const name of ["move_spot_not_found", "confirm_spot_not_found", "undo_spot_not_found", "undo_nothing_to_undo"]) {
      expect(responses[name].status).toBe(500);
      expect((responses[name].body as { code: string }).code).toBe("P0002");
    }
  });

  it("a known permanent code in the body wins over the HTTP 500", async () => {
    expect(await replay("move_spot_not_found")).toEqual({ ok: false, code: "spot_not_found" });
    expect(await replay("confirm_spot_not_found")).toEqual({ ok: false, code: "spot_not_found" });
    expect(await replay("undo_spot_not_found")).toEqual({ ok: false, code: "spot_not_found" });
    expect(await replay("undo_nothing_to_undo")).toEqual({ ok: false, code: "nothing_to_undo" });
    expect(saveFailureKind("spot_not_found")).toBe("permanent");
    expect(saveFailureKind("nothing_to_undo")).toBe("permanent");
  });

  it("every captured 4xx server code is permanent", async () => {
    expect(await replay("move_spot_changed")).toEqual({ ok: false, code: "spot_changed" });
    expect(await replay("move_bad_coordinate")).toEqual({ ok: false, code: "bad_coordinate" });
    expect(await replay("move_bad_source")).toEqual({ ok: false, code: "bad_source" });
    for (const code of ["spot_changed", "bad_coordinate", "bad_source"]) expect(saveFailureKind(code)).toBe("permanent");
  });

  it("no session (anon 401, permission denied) still stops the flush", async () => {
    const result = await replay("anon_move_not_admin");
    expect(result).toEqual({ ok: false, code: "session_expired" });
    expect(saveFailureKind("session_expired")).toBe("stop");
  });

  it("a bare 500 with no known code still stops the flush", async () => {
    const result = await callAdminRpc({
      origin: "https://staging.example",
      anonKey: "anon",
      accessToken: "token",
      name: "admin_move_spot",
      body: {},
      fetcher: (async () => new Response(JSON.stringify({ code: "XX000", message: "internal error" }), { status: 500 })) as typeof fetch,
    });
    expect(result).toEqual({ ok: false, code: "server_error" });
  });

  it("a deleted spot (the real 500) is marked failed and the next queued edit is still sent", async () => {
    const item = (requestId: string) => ({ requestId, spotId: requestId, kind: "confirm", status: "pending" }) as unknown as FieldQueueItem;
    const outcome = await flushPending({
      items: [item("gone"), item("undo-gone"), item("next")],
      token: "t",
      refresh: async () => "t",
      send: async (entry) => {
        if (entry.requestId === "next") return { ok: true };
        const result = await replay(entry.requestId === "gone" ? "move_spot_not_found" : "undo_nothing_to_undo");
        return result.ok ? { ok: true } : { ok: false, code: result.code };
      },
    });
    expect(outcome).toEqual({
      sent: ["next"],
      rejected: [
        { requestId: "gone", code: "spot_not_found" },
        { requestId: "undo-gone", code: "nothing_to_undo" },
      ],
      stopped: null,
    });
  });
});
