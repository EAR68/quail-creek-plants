import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const env = vi.hoisted(() => ({
  online: true,
  appListeners: [] as ((state: string) => void)[],
  netListeners: [] as ((state: { isConnected: boolean; isInternetReachable: boolean }) => void)[],
  run: vi.fn(async (_input: { userId: string }) => null),
  team: { ready: true, isAdmin: true, userId: "u1" as string | null, accessToken: "t" as string | null, refreshAccessToken: async () => "t" as string | null },
}));

vi.mock("react-native", () => ({
  AppState: { addEventListener: (_t: string, fn: (state: string) => void) => { env.appListeners.push(fn); return { remove() {} }; } },
}));
vi.mock("expo-network", () => ({
  getNetworkStateAsync: () => Promise.resolve({ isConnected: env.online, isInternetReachable: env.online }),
  addNetworkStateListener: (fn: (state: { isConnected: boolean; isInternetReachable: boolean }) => void) => { env.netListeners.push(fn); return { remove() {} }; },
}));
vi.mock("@/state/TeamAuth", () => ({ useTeamAuth: () => env.team }));
vi.mock("@/services/fieldQueueFlush", () => ({ runFieldQueueFlush: env.run, sendFieldEdit: vi.fn() }));

import { FieldQueueFlusher } from "@/state/FieldQueueFlusher";

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

describe("FieldQueueFlusher", () => {
  beforeEach(() => {
    env.online = true;
    env.appListeners = [];
    env.netListeners = [];
    env.run.mockClear();
    env.team = { ...env.team, isAdmin: true, userId: "u1" };
  });

  it("VC47-06: flushes on app start when online and signed in as admin", async () => {
    await act(async () => { create(createElement(FieldQueueFlusher)); });
    await settle();
    expect(env.run).toHaveBeenCalledTimes(1);
    expect(env.run.mock.calls[0][0]).toMatchObject({ userId: "u1" });
  });

  it("VC47-06: flushes again when the app returns to the foreground or the connection returns", async () => {
    await act(async () => { create(createElement(FieldQueueFlusher)); });
    await settle();
    await act(async () => { env.appListeners.forEach((fn) => fn("active")); });
    await settle();
    await act(async () => { env.netListeners.forEach((fn) => fn({ isConnected: false, isInternetReachable: false })); });
    await act(async () => { env.netListeners.forEach((fn) => fn({ isConnected: true, isInternetReachable: true })); });
    await settle();
    expect(env.run).toHaveBeenCalledTimes(3);
  });

  it("does nothing offline or when not an admin", async () => {
    env.online = false;
    await act(async () => { create(createElement(FieldQueueFlusher)); });
    await settle();
    await act(async () => { env.appListeners.forEach((fn) => fn("active")); });
    await settle();
    expect(env.run).not.toHaveBeenCalled();
    env.online = true;
    env.team = { ...env.team, isAdmin: false };
    await act(async () => { create(createElement(FieldQueueFlusher)); });
    await settle();
    expect(env.run).not.toHaveBeenCalled();
  });
});
