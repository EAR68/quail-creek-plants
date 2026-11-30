import { afterEach, describe, expect, it, vi } from "vitest";

import { callAdminRpc } from "@/services/adminRpc";
import { fetchSpotChecks } from "@/services/spotChecks";
import stagingRows from "@/services/__fixtures__/stagingSpotChecks.json";

/**
 * VC51-03: admin_spot_checks is a set-returning function, so PostgREST answers
 * with a JSON array. These rows are staging's real answer shape for Lantana 1
 * and Mulga 1 (read-only, 2026-11-30). The tests stub only fetch, below callAdminRpc.
 */
const answer = () =>
  new Response(JSON.stringify(stagingRows), { status: 200, headers: { "Content-Type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("VC51-03 admin RPC array answers", () => {
  it("callAdminRpc keeps an array answer instead of turning it into {}", async () => {
    const result = await callAdminRpc({
      origin: "https://hygtvkiwgcqxmzxjvpwl.supabase.co",
      anonKey: "anon",
      accessToken: "token",
      name: "admin_spot_checks",
      body: { location_ids: ["lantana-1", "mulga-1"] },
      fetcher: async () => answer(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.data).toEqual(stagingRows);
  });

  it("callAdminRpc still returns an object answer as an object", async () => {
    const result = await callAdminRpc({
      origin: "https://hygtvkiwgcqxmzxjvpwl.supabase.co",
      anonKey: "anon",
      accessToken: "token",
      name: "admin_confirm_spot",
      body: {},
      fetcher: async () => new Response(JSON.stringify({ revision: 3 }), { status: 200 }),
    });
    expect(result).toEqual({ ok: true, data: { revision: 3 } });
  });

  it("fetchSpotChecks shows Lantana 1 and Mulga 1 as checked from the staging answer", async () => {
    vi.stubEnv("EXPO_PUBLIC_CATALOG_SOURCE", "staging");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://hygtvkiwgcqxmzxjvpwl.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "anon");
    const fetcher = vi.fn(async () => answer());
    vi.stubGlobal("fetch", fetcher);
    const checks = await fetchSpotChecks(["lantana-1", "mulga-1", "red-yucca-3"], "token");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain("/rest/v1/rpc/admin_spot_checks");
    expect(checks).toEqual({
      "lantana-1": { at: "2026-11-30T07:24:36.543134+00:00", by: "Eric" },
      "mulga-1": { at: "2026-11-30T05:01:23.156605+00:00", by: "Eric" },
    });
  });
});
