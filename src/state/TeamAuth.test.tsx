import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type RpcAnswer = { data: unknown; error: { message: string } | null; status: number };

const env = vi.hoisted(() => ({
  appListeners: [] as ((state: string) => void)[],
  netListeners: [] as ((state: { isConnected: boolean; isInternetReachable: boolean }) => void)[],
  answers: [] as (() => Promise<RpcAnswer>)[],
  calls: 0,
}));

vi.mock("react-native", () => ({
  AppState: { addEventListener: (_t: string, fn: (state: string) => void) => { env.appListeners.push(fn); return { remove() {} }; } },
}));
vi.mock("expo-network", () => ({
  addNetworkStateListener: (fn: (state: { isConnected: boolean; isInternetReachable: boolean }) => void) => { env.netListeners.push(fn); return { remove() {} }; },
}));
vi.mock("expo-secure-store", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1", email: "eric@example.com" } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    rpc: () => {
      env.calls += 1;
      const next = env.answers.shift();
      return next ? next() : Promise.resolve({ data: { admin: true, display_name: "Eric" }, error: null, status: 200 });
    },
  }),
}));

process.env.EXPO_PUBLIC_CATALOG_SOURCE = "remote";
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
process.env.EXPO_PUBLIC_SUPABASE_URL = ["https://", "abcdefghijklmnopqrst", ".supabase.co"].join("");

import { ADMIN_CHECK_TIMEOUT_MS, ADMIN_RECHECK_MS, TeamAuthProvider, useTeamAuth } from "@/state/TeamAuth";

let seen: ReturnType<typeof useTeamAuth> | null = null;
function Probe() {
  seen = useTeamAuth();
  return null;
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const offlineFailure = () => Promise.resolve({ data: null, error: { message: "TypeError: Network request failed" }, status: 0 });

describe("VC49-04: the admin check after an offline start", () => {
  beforeEach(() => {
    env.appListeners = [];
    env.netListeners = [];
    env.answers = [];
    env.calls = 0;
    seen = null;
  });

  async function start() {
    await act(async () => {
      create(createElement(TeamAuthProvider, null, createElement(Probe)));
    });
    await settle();
  }

  it("retries when the connection comes back, then shows the admin", async () => {
    env.answers.push(offlineFailure);
    await start();
    expect(seen?.isAdmin).toBe(false);
    await act(async () => { env.netListeners.forEach((fn) => fn({ isConnected: true, isInternetReachable: true })); });
    await settle();
    expect(env.calls).toBe(2);
    expect(seen?.isAdmin).toBe(true);
  });

  it("retries when the app comes back to the foreground", async () => {
    env.answers.push(offlineFailure);
    await start();
    expect(seen?.isAdmin).toBe(false);
    await act(async () => { env.appListeners.forEach((fn) => fn("active")); });
    await settle();
    expect(seen?.isAdmin).toBe(true);
  });

  it("a network failure on a later check does not take admin away", async () => {
    await start();
    expect(seen?.isAdmin).toBe(true);
    env.answers.push(offlineFailure);
    await act(async () => { env.appListeners.forEach((fn) => fn("active")); });
    await settle();
    expect(env.calls).toBe(2);
    expect(seen?.isAdmin).toBe(true);
  });

  it("a real 'not admin' answer still removes admin", async () => {
    await start();
    env.answers.push(() => Promise.resolve({ data: { admin: false }, error: null, status: 200 }));
    await act(async () => { env.appListeners.forEach((fn) => fn("active")); });
    await settle();
    expect(seen?.isAdmin).toBe(false);
  });

  it("a check that never answers (silent drop) is given up and tried again on its own", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    try {
      env.answers.push(() => new Promise(() => undefined));
      await act(async () => {
        create(createElement(TeamAuthProvider, null, createElement(Probe)));
      });
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(seen?.isAdmin).toBe(false);
      expect(env.calls).toBe(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(ADMIN_CHECK_TIMEOUT_MS + ADMIN_RECHECK_MS + 10); });
      expect(env.calls).toBe(2);
      expect(seen?.isAdmin).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
