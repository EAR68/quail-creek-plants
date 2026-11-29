import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CatalogProvider } from "@/state/CatalogProvider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type NetState = { isConnected?: boolean; isInternetReachable?: boolean };

const network = vi.hoisted(() => {
  const listeners = new Set<(state: NetState) => void>();
  return {
    listeners,
    state: { isConnected: true, isInternetReachable: true } as NetState,
  };
});

const appState = vi.hoisted(() => {
  const listeners = new Set<(state: string) => void>();
  return { listeners };
});

const fetchGate = vi.hoisted(() => ({
  mode: "fail" as "fail" | "hang",
  calls: 0,
}));

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      appState.listeners.add(listener);
      return { remove: () => appState.listeners.delete(listener) };
    },
  },
  Platform: { OS: "android" },
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: vi.fn(async () => network.state),
  addNetworkStateListener: (listener: (state: NetState) => void) => {
    network.listeners.add(listener);
    return { remove: () => network.listeners.delete(listener) };
  },
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
  },
}));

const OFFLINE: NetState = { isConnected: false, isInternetReachable: false };
const ONLINE: NetState = { isConnected: true, isInternetReachable: true };

function emitNetwork(state: NetState) {
  for (const listener of network.listeners) listener(state);
}

function emitAppState(state: string) {
  for (const listener of appState.listeners) listener(state);
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function waitForFetches(count: number) {
  for (let attempt = 0; attempt < 30 && fetchGate.calls < count; attempt += 1) {
    await settle();
  }
  expect(fetchGate.calls).toBe(count);
}

describe("catalog retry wiring", () => {
  let renderer: ReactTestRenderer | null = null;
  let previousDev: boolean | undefined;
  const env = {
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  };

  beforeEach(() => {
    previousDev = (globalThis as { __DEV__?: boolean }).__DEV__;
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    fetchGate.mode = "fail";
    fetchGate.calls = 0;
    network.listeners.clear();
    network.state = ONLINE;
    appState.listeners.clear();
    process.env.EXPO_PUBLIC_CATALOG_SOURCE = "remote";
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "publishable-test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, _init?: { signal?: AbortSignal }) => {
        if (String(url).includes("/plants")) fetchGate.calls += 1;
        if (fetchGate.mode === "hang") return new Promise(() => undefined);
        return Promise.reject(new Error("network down"));
      }),
    );
    vi.useFakeTimers();
  });

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = null;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    process.env.EXPO_PUBLIC_CATALOG_SOURCE = env.EXPO_PUBLIC_CATALOG_SOURCE;
    process.env.EXPO_PUBLIC_SUPABASE_URL = env.EXPO_PUBLIC_SUPABASE_URL;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (previousDev === undefined) delete (globalThis as { __DEV__?: boolean }).__DEV__;
    else (globalThis as { __DEV__?: boolean }).__DEV__ = previousDev;
  });

  async function mountAndFailThreeTimes() {
    await act(async () => {
      renderer = create(createElement(CatalogProvider, null, createElement("child")));
    });
    await waitForFetches(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitForFetches(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    await waitForFetches(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(44_000);
    });
    expect(fetchGate.calls).toBe(3);
  }

  it("retries immediately and resets the backoff when the network goes from offline to online", async () => {
    await mountAndFailThreeTimes();
    await act(async () => {
      emitNetwork(OFFLINE);
      emitNetwork(ONLINE);
    });
    await waitForFetches(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchGate.calls).toBe(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await waitForFetches(5);
  });

  it("retries immediately and resets the backoff when the app becomes active", async () => {
    await mountAndFailThreeTimes();
    await act(async () => {
      emitAppState("background");
      emitAppState("active");
    });
    await waitForFetches(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchGate.calls).toBe(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    await waitForFetches(5);
  });

  it("does not start another catalog fetch while a retry is already in flight", async () => {
    await mountAndFailThreeTimes();
    fetchGate.mode = "hang";
    await act(async () => {
      emitNetwork(OFFLINE);
      emitNetwork(ONLINE);
    });
    await waitForFetches(4);
    await act(async () => {
      emitNetwork(OFFLINE);
      emitNetwork(ONLINE);
      emitAppState("active");
    });
    await settle();
    expect(fetchGate.calls).toBe(4);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchGate.calls).toBe(4);
  });
});
