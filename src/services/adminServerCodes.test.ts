import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_SAVE_TIMEOUT_MS, adminErrorCode, callAdminRpc } from "@/services/adminRpc";
import { flushPending, requeueStaleSaving, saveFailureKind } from "@/services/fieldQueueFlush";
import type { FieldQueueItem } from "@/services/fieldQueue";

/**
 * Reads the server functions the field-check queue calls, as the migrations
 * leave them (later files replace earlier definitions), and every function
 * they reach. Every code they can raise must be known to the app, so a new
 * server code fails this test instead of silently stopping the queue (VC48-05).
 */
function serverCodes(): string[] {
  const dir = path.join(process.cwd(), "supabase/migrations");
  const bodies = new Map<string, string>();
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    const text = readFileSync(path.join(dir, file), "utf8");
    const header = /create\s+(?:or\s+replace\s+)?function\s+([a-z_]+\.[a-z_0-9]+)\s*\(/gi;
    let match: RegExpExecArray | null;
    while ((match = header.exec(text))) {
      const start = match.index;
      const open = text.indexOf("as $function$", start);
      const close = open < 0 ? -1 : text.indexOf("$function$;", open + 13);
      if (open < 0 || close < 0) continue;
      bodies.set(match[1].toLowerCase(), text.slice(open, close));
    }
  }
  const seen = new Set<string>();
  const todo = [
    "public.admin_confirm_spot",
    "public.admin_move_spot",
    "public.admin_undo_spot",
    "public.admin_add_location",
    "public.admin_add_location_photo",
    "public.admin_remove_added_location",
  ];
  while (todo.length) {
    const name = todo.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    const body = bodies.get(name);
    if (!body) throw new Error(`missing server function ${name}`);
    for (const other of bodies.keys()) {
      if (!seen.has(other) && new RegExp(`\\b${other.replace(".", "\\.")}\\s*\\(`).test(body)) todo.push(other);
    }
  }
  const codes = new Set<string>();
  for (const name of seen) {
    for (const hit of bodies.get(name)!.matchAll(/raise\s+exception\s+'([a-z_]+)'/gi)) codes.add(hit[1]);
  }
  return [...codes].sort();
}

const item = (requestId: string): FieldQueueItem => ({
  requestId, userId: "u1", spotId: `spot-${requestId}`, kind: "move", baseLat: 1, baseLon: 1, lat: 1.0001, lon: 1,
  source: "arrows", allowFar: false, undoOf: null, status: "pending", updatedAt: 1,
});

describe("server error codes (VC48-05)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("finds the codes the three admin RPCs can raise", () => {
    const codes = serverCodes();
    expect(codes).toEqual(expect.arrayContaining(["spot_not_found", "nothing_to_undo", "spot_changed", "not_admin"]));
    expect(codes.length).toBeGreaterThanOrEqual(12);
  });

  it("the app recognises every server code by name", () => {
    for (const code of serverCodes()) expect(adminErrorCode(code)).toBe(code);
  });

  it("every server code is either a permanent failure or a session/server stop, and only those stop", () => {
    const stops = serverCodes().filter((code) => saveFailureKind(code) !== "permanent");
    expect(stops.sort()).toEqual(["not_admin", "revision_missing"]);
    for (const code of ["could_not_save", "timeout", "session_expired", "server_error"]) expect(saveFailureKind(code)).not.toBe("permanent");
    expect(saveFailureKind("save_failed")).toBe("permanent");
  });

  it("a permanent server code marks the item failed and the flush goes on", async () => {
    for (const code of serverCodes().filter((entry) => saveFailureKind(entry) === "permanent")) {
      const outcome = await flushPending({
        items: [item("a"), item("b")],
        token: "t",
        refresh: async () => "t",
        send: async (entry) => (entry.requestId === "a" ? { ok: false, code } : { ok: true }),
      });
      expect({ code, outcome }).toEqual({ code, outcome: { sent: ["b"], rejected: [{ requestId: "a", code }], stopped: null } });
    }
  });

  it("an expired session and a 5xx stop the flush", async () => {
    const jwt = await callAdminRpc({
      origin: "https://example.test", anonKey: "anon", accessToken: "t", name: "admin_move_spot", body: {},
      fetcher: async () => new Response(JSON.stringify({ code: "PGRST301", message: "JWT expired" }), { status: 401 }),
    });
    expect(jwt).toEqual({ ok: false, code: "session_expired" });
    const down = await callAdminRpc({
      origin: "https://example.test", anonKey: "anon", accessToken: "t", name: "admin_move_spot", body: {},
      fetcher: async () => new Response("bad gateway", { status: 502 }),
    });
    expect(down).toEqual({ ok: false, code: "server_error" });
    const raised = await callAdminRpc({
      origin: "https://example.test", anonKey: "anon", accessToken: "t", name: "admin_move_spot", body: {},
      // PostgREST answers P0002 with HTTP 500 (see stagingErrors.test.ts for the real capture).
      fetcher: async () => new Response(JSON.stringify({ code: "P0002", message: "spot_not_found" }), { status: 500 }),
    });
    expect(raised).toEqual({ ok: false, code: "spot_not_found" });
  });

  it("requeues edits left in 'saving' by a closed app", () => {
    const left = requeueStaleSaving([{ ...item("a"), status: "saving" }, { ...item("b"), status: "failed" }, item("c")]);
    expect(left.map((entry) => entry.status)).toEqual(["pending", "failed", "pending"]);
  });
});

describe("save timeout (VC48-02)", () => {
  it("gives up after about 15 seconds on a network that never answers", async () => {
    vi.useFakeTimers();
    let aborted = false;
    const pending = callAdminRpc({
      origin: "https://example.test", anonKey: "anon", accessToken: "t", name: "admin_confirm_spot", body: {},
      fetcher: (_url, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      }),
    });
    expect(ADMIN_SAVE_TIMEOUT_MS).toBe(15_000);
    await vi.advanceTimersByTimeAsync(14_000);
    let settled = false;
    void pending.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await pending).toEqual({ ok: false, code: "timeout" });
    expect(aborted).toBe(true);
  });

  it("times out even if the fetch ignores the abort signal", async () => {
    vi.useFakeTimers();
    const pending = callAdminRpc({
      origin: "https://example.test", anonKey: "anon", accessToken: "t", name: "admin_undo_spot", body: {},
      fetcher: () => new Promise<Response>(() => undefined),
    });
    await vi.advanceTimersByTimeAsync(15_100);
    expect(await pending).toEqual({ ok: false, code: "timeout" });
  });
});
