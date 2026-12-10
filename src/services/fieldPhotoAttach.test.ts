import { afterEach, describe, expect, it, vi } from "vitest";

import type { FieldQueueItem } from "@/services/fieldQueue";
import { sendFieldEdit } from "@/services/fieldQueueFlush";

vi.mock("@/services/fieldPhotoCapture", () => ({
  readStoredPhoto: async () => new Uint8Array([1, 2, 3]),
}));

const photo: FieldQueueItem = {
  requestId: "aaaa1111-1111-4111-8111-aaaaaaaaaaaa",
  userId: "u1",
  spotId: "ocotillo-field-aaaaaaaa#aaaa1111-1111-4111-8111-aaaaaaaaaaaa",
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
  plantId: "ocotillo",
  locationId: "ocotillo-field-aaaaaaaa",
  photoId: "aaaa1111-1111-4111-8111-aaaaaaaaaaaa",
  localPath: "file://field-photos/a.jpg",
  caption: "Ocotillo: a photo from this spot",
};

function stubFetch(rpcMessage: string) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push(`${method} ${url}`);
    if (String(url).includes("/storage/v1/object/") && method === "POST") return new Response("{}", { status: 200 });
    if (method === "DELETE") return new Response("{}", { status: 200 });
    if (String(url).includes("/rpc/admin_add_location_photo")) {
      if (rpcMessage === "session_expired") {
        return new Response(JSON.stringify({ message: "JWT expired", code: "PGRST301" }), { status: 401 });
      }
      return new Response(JSON.stringify({ message: rpcMessage, code: "P0001" }), { status: 400 });
    }
    return new Response("{}", { status: 500 });
  });
  return calls;
}

describe("a refused photo row deletes the uploaded file", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("deletes the storage object when the row insert is refused", async () => {
    vi.stubEnv("EXPO_PUBLIC_CATALOG_SOURCE", "staging");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://hygtvkiwgcqxmzxjvpwl.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    const calls = stubFetch("too_many_photos");
    const result = await sendFieldEdit(photo, false, "token");
    expect(result).toEqual({ ok: false, code: "too_many_photos" });
    expect(calls.some((call) => call.startsWith("DELETE "))).toBe(true);
  });

  it("deletes the storage object when the token expired, and keeps that a session failure", async () => {
    vi.stubEnv("EXPO_PUBLIC_CATALOG_SOURCE", "staging");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://hygtvkiwgcqxmzxjvpwl.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    const calls = stubFetch("session_expired");
    const result = await sendFieldEdit(photo, false, "token");
    expect(result).toEqual({ ok: false, code: "session_expired" });
    expect(calls.some((call) => call.startsWith("DELETE "))).toBe(true);
  });

  it("leaves the file when the insert request never got an answer", async () => {
    vi.stubEnv("EXPO_PUBLIC_CATALOG_SOURCE", "staging");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_URL", "https://hygtvkiwgcqxmzxjvpwl.supabase.co");
    vi.stubEnv("EXPO_PUBLIC_SUPABASE_ANON_KEY", "publishable");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (String(url).includes("/storage/v1/object/") && method === "POST") return new Response("{}", { status: 200 });
      if (String(url).includes("/rpc/")) throw new Error("offline");
      return new Response("{}", { status: 500 });
    });
    const result = await sendFieldEdit(photo, false, "token");
    expect(result).toEqual({ ok: false, code: "could_not_save" });
    expect(calls.some((call) => call.startsWith("DELETE "))).toBe(false);
  });
});
