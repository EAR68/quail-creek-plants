import { createElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { homeScreenModel } from "@/data/homeScreen";
import { SAVED_PLANTS_NOTE } from "@/services/remoteCatalog";
import { CatalogProvider, useCatalog } from "@/state/CatalogProvider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const network = vi.hoisted(() => ({
  state: { isConnected: true, isInternetReachable: true },
}));

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: () => ({ remove: () => undefined }),
  },
  Platform: { OS: "android" },
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: vi.fn(async () => network.state),
  addNetworkStateListener: () => ({ remove: () => undefined }),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
  },
}));

const shown = { label: "", banner: "", first: "" };

function HomeProbe() {
  const catalog = useCatalog();
  const model = homeScreenModel({
    catalogReady: catalog.ready,
    plants: catalog.plants,
    listReady: true,
    origin: null,
    date: new Date("2026-10-25T19:00:00.000Z"),
  });
  shown.label = model.loading ? "loading" : model.count === 1 ? "1 plant" : `${model.count} plants`;
  shown.banner = catalog.savedNote ? SAVED_PLANTS_NOTE : "";
  shown.first = catalog.plants[0]?.id ?? "";
  return null;
}

describe("live catalog replaces the on-phone list", () => {
  let previousDev: boolean | undefined;
  const env = {
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  };

  beforeEach(() => {
    previousDev = (globalThis as { __DEV__?: boolean }).__DEV__;
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    process.env.EXPO_PUBLIC_CATALOG_SOURCE = "remote";
    process.env.EXPO_PUBLIC_SUPABASE_URL = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "publishable-test-key";
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.EXPO_PUBLIC_CATALOG_SOURCE = env.EXPO_PUBLIC_CATALOG_SOURCE;
    process.env.EXPO_PUBLIC_SUPABASE_URL = env.EXPO_PUBLIC_SUPABASE_URL;
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    if (previousDev === undefined) delete (globalThis as { __DEV__?: boolean }).__DEV__;
    else (globalThis as { __DEV__?: boolean }).__DEV__ = previousDev;
    vi.restoreAllMocks();
  });

  it("updates the home count and clears the offline banner when the live list arrives", async () => {
    const fetcher = vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      const body = path.endsWith("/plants")
        ? [{ id: "live-ocotillo", common_name: "Live Ocotillo" }]
        : path.endsWith("/photos")
          ? [{ id: "photo-1", plant_id: "live-ocotillo", file: "live.jpg", caption: "Live", sort_order: 1 }]
          : path.endsWith("/plant_locations")
            ? [{ id: "live-ocotillo-1", plant_id: "live-ocotillo", lat: "31.89", lon: "-110.94", status: "approved" }]
            : [{ photo_id: "photo-1", plant_id: "live-ocotillo", location_id: "live-ocotillo-1" }];
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetcher);
    let renderer: ReactTestRenderer | null = null;
    await act(async () => {
      renderer = create(createElement(CatalogProvider, null, createElement(HomeProbe)));
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(shown.label).toBe("1 plant");
    expect(shown.first).toBe("live-ocotillo");
    expect(shown.banner).toBe("");
    act(() => {
      renderer?.unmount();
    });
  });
});
