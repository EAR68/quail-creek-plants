import { describe, expect, it } from "vitest";

import { adminErrorCopy, callAdminRpc } from "@/services/adminRpc";

describe("admin save errors", () => {
  it("keeps the connection sentence for a failed fetch and a timeout code", async () => {
    const result = await callAdminRpc({
      origin: "https://example.test",
      anonKey: "anon",
      accessToken: "token",
      name: "admin_move_spot",
      body: {},
      fetcher: async () => {
        throw new TypeError("Network request failed");
      },
    });
    expect(result).toEqual({ ok: false, code: "could_not_save" });
    expect(adminErrorCopy("could_not_save")).toBe("Couldn't save. Check your connection.");
  });

  it("does not call a Postgres uuid error a connection problem", async () => {
    const result = await callAdminRpc({
      origin: "https://example.test",
      anonKey: "anon",
      accessToken: "token",
      name: "admin_confirm_spot",
      body: {},
      fetcher: async () =>
        new Response(JSON.stringify({ message: 'invalid input syntax for type uuid: "req-1794560"', code: "22P02" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    });
    expect(result).toEqual({ ok: false, code: "save_failed" });
    expect(adminErrorCopy("save_failed")).toBe("Couldn't save. Please try again.");
    expect(adminErrorCopy("not_admin")).toBe("You're not signed in as team. Sign in again.");
  });
});
