import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ADMIN_ATTEMPT_TIMEOUT_MS, ADMIN_SAVE_TIMEOUT_MS, callAdminRpc } from "@/services/adminRpc";

const base = { origin: "https://example.test", anonKey: "anon", accessToken: "token", name: "admin_undo_spot", body: { request_id: "r-1", undo_of: "m-1" } };
const ok = () => new Response(JSON.stringify({ status: "undone" }), { status: 200, headers: { "content-type": "application/json" } });

describe("VC54-07: an admin RPC on a dead pooled connection gets a fresh one and one retry", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a fetch that throws: drops the pooled connections, asks again with the same request id, and succeeds", async () => {
    const evict = vi.fn();
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(ok());
    const result = await callAdminRpc({ ...base, fetcher, evict });
    expect(result.ok).toBe(true);
    expect(evict).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]![1]!.body).toBe(fetcher.mock.calls[1]![1]!.body);
  });

  it("a request that hangs on the dead connection is cut off after the first attempt's limit, then retried fresh inside the 15 s budget", async () => {
    vi.useFakeTimers();
    const evict = vi.fn();
    const signals: AbortSignal[] = [];
    const fetcher = vi.fn<typeof fetch>((_url, init) => {
      signals.push(init!.signal!);
      if (signals.length === 1) return new Promise<Response>(() => undefined);
      return Promise.resolve(ok());
    });
    const pending = callAdminRpc({ ...base, fetcher, evict });
    await vi.advanceTimersByTimeAsync(ADMIN_ATTEMPT_TIMEOUT_MS + 10);
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(signals[0]!.aborted).toBe(true);
    expect(evict).toHaveBeenCalledTimes(1);
    expect(ADMIN_ATTEMPT_TIMEOUT_MS).toBeLessThan(ADMIN_SAVE_TIMEOUT_MS / 2 + 1);
  });

  it("an answer from the server is final: no retry on a 500 or a known error", async () => {
    const evict = vi.fn();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ message: "boom" }), { status: 500 }));
    const result = await callAdminRpc({ ...base, fetcher, evict });
    expect(result).toEqual({ ok: false, code: "server_error" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(evict).not.toHaveBeenCalled();
  });

  it("both attempts dead: 'timeout' by the 15 s budget, never later", async () => {
    vi.useFakeTimers();
    const evict = vi.fn();
    const fetcher = vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined));
    let done: unknown = null;
    void callAdminRpc({ ...base, fetcher, evict }).then((value) => { done = value; });
    await vi.advanceTimersByTimeAsync(ADMIN_SAVE_TIMEOUT_MS - 10);
    expect(done).toBeNull();
    await vi.advanceTimersByTimeAsync(20);
    expect(done).toEqual({ ok: false, code: "timeout" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("no retry when too little of the budget is left", async () => {
    const evict = vi.fn();
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("Network request failed"));
    const result = await callAdminRpc({ ...base, fetcher, evict, timeoutMs: 1500 });
    expect(result).toEqual({ ok: false, code: "could_not_save" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("the native side shares one OkHttp pool with 10 s HTTP/2 pings, and JS can empty it", () => {
    const native = readFileSync("modules/qc-location/android/src/main/java/expo/modules/qclocation/QcNetwork.kt", "utf8");
    expect(native).toContain("setOkHttpClientFactory");
    expect(native).toContain(".pingInterval(PING_SECONDS, TimeUnit.SECONDS)");
    expect(native).toContain("pool.evictAll()");
    const config = JSON.parse(readFileSync("modules/qc-location/expo-module.config.json", "utf8")) as { android: { modules: string[] } };
    expect(config.android.modules).toContain("expo.modules.qclocation.QcNetworkModule");
    const pkg = readFileSync("modules/qc-location/android/src/main/java/expo/modules/qclocation/QcNetworkPackage.kt", "utf8");
    expect(pkg).toMatch(/import expo\.modules\.core\.interfaces\.Package\b/);
  });
});
