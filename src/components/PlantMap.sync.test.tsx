import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MapPinInput } from "@/components/mapHtml";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const canvas = vi.hoisted(() => ({
  mounts: 0,
  htmls: [] as string[],
  calls: [] as { name: string; args: unknown[] }[],
  onMessage: null as null | ((raw: string) => void),
  net: [] as ((state: { isConnected: boolean; isInternetReachable: boolean }) => void)[],
}));

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    return createElement(name, props, props.children);
  };
}

vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }) },
  StyleSheet: { create: (styles: unknown) => styles },
  View: host("View"),
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: () => Promise.resolve({ isConnected: true, isInternetReachable: true }),
  addNetworkStateListener: (fn: (state: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
    canvas.net.push(fn);
    return { remove() {} };
  },
}));

vi.mock("@/components/ui", () => ({ AppText: host("AppText") }));
vi.mock("@/components/OfflineMapCard", () => ({
  OfflineMapCard: host("OfflineMapCard"),
  useTryAgain: () => ({ label: "Try again", busy: false, announcement: null, press() {} }),
}));

vi.mock("@/components/MapCanvas", async () => {
  const react = await import("react");
  return {
    MapCanvas: forwardRef(function MapCanvas(
      props: { html: string; onMessage: (raw: string) => void },
      ref: Ref<Record<string, (...args: unknown[]) => void>>,
    ) {
      react.useEffect(() => {
        canvas.mounts += 1;
      }, []);
      canvas.htmls.push(props.html);
      canvas.onMessage = props.onMessage;
      const record = (name: string) => (...args: unknown[]) => {
        canvas.calls.push({ name, args });
      };
      useImperativeHandle(ref, () => ({
        setUserLocation: record("setUserLocation"),
        setSelected: record("setSelected"),
        setChrome: record("setChrome"),
        focusSpots: record("focusSpots"),
        focusOneSpot: record("focusOneSpot"),
        clearSpotZoom: record("clearSpotZoom"),
        restoreView: record("restoreView"),
        retryTiles: record("retryTiles"),
        ping: record("ping"),
        reload: record("reload"),
        setFieldCheck: record("setFieldCheck"),
        setFieldMarks: record("setFieldMarks"),
        setPins: record("setPins"),
      }));
      return createElement("MapCanvas", null);
    }),
  };
});

import { PlantMap } from "@/components/PlantMap";

const pin = (id: string, extra: Partial<MapPinInput> = {}): MapPinInput => ({
  id,
  name: id,
  number: 1,
  latitude: 31.8937,
  longitude: -110.9434,
  color: "#2F5D3A",
  opacity: 1,
  numbered: false,
  ...extra,
});

async function mount(pins: MapPinInput[], fieldCheck = false, extra: Record<string, unknown> = {}) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(createElement(PlantMap, { pins, fieldCheck, fallbackMode: "parent", ...extra }));
  });
  await act(async () => {
    canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
    canvas.onMessage?.(JSON.stringify({ type: "ready" }));
  });
  return tree;
}

describe("PlantMap live pin updates", () => {
  beforeEach(() => {
    canvas.net = [];
    canvas.mounts = 0;
    canvas.htmls = [];
    canvas.calls = [];
  });

  it("VC47-01: a queued move updates the pin in the open page and never reloads the WebView", async () => {
    const before = [pin("ocotillo"), pin("lantana")];
    const tree = await mount(before, true);
    const firstHtml = canvas.htmls.at(-1);
    canvas.calls = [];
    const moved = [pin("ocotillo", { latitude: 31.8939, waiting: true }), pin("lantana")];
    await act(async () => {
      tree.update(createElement(PlantMap, { pins: moved, fieldCheck: true, fallbackMode: "parent" }));
    });
    expect(canvas.mounts).toBe(1);
    expect(canvas.htmls.at(-1)).toBe(firstHtml);
    expect(canvas.calls.some((call) => call.name === "reload")).toBe(false);
    const push = canvas.calls.filter((call) => call.name === "setPins");
    expect(push).toHaveLength(1);
    expect((push[0].args[0] as MapPinInput[])[0]).toMatchObject({ id: "ocotillo", latitude: 31.8939 });
  });

  it("VC47-02: Show all plants pushes full-opacity, un-numbered pins into the same page", async () => {
    const spotMode = [
      pin("orange-jubilee", { numbered: true, number: 1, color: "#A3402A", radius: 36 }),
      pin("orange-jubilee", { numbered: true, number: 2, color: "#A3402A" }),
      pin("lantana", { opacity: 0.35, tappable: false }),
    ];
    const tree = await mount(spotMode, false, { spotSetId: "orange-jubilee" });
    expect(canvas.calls.some((call) => call.name === "focusSpots")).toBe(true);
    const firstHtml = canvas.htmls.at(-1);
    canvas.calls = [];
    const all = [pin("orange-jubilee"), pin("orange-jubilee", { number: 2 }), pin("lantana")];
    await act(async () => {
      tree.update(createElement(PlantMap, { pins: all, fallbackMode: "parent", spotSetId: null }));
    });
    expect(canvas.htmls.at(-1)).toBe(firstHtml);
    const push = canvas.calls.filter((call) => call.name === "setPins");
    expect(push).toHaveLength(1);
    const sent = push[0].args[0] as MapPinInput[];
    expect(sent.every((item) => item.numbered === false && item.opacity === 1)).toBe(true);
    const order = canvas.calls.map((call) => call.name);
    expect(order.indexOf("setPins")).toBeLessThan(order.lastIndexOf("setSelected"));
  });

  it("does not push again when only badges change", async () => {
    const tree = await mount([pin("ocotillo")], true);
    canvas.calls = [];
    await act(async () => {
      tree.update(createElement(PlantMap, { pins: [pin("ocotillo", { checked: true })], fieldCheck: true, fallbackMode: "parent" }));
    });
    expect(canvas.calls.filter((call) => call.name === "setPins")).toHaveLength(0);
    expect(canvas.calls.filter((call) => call.name === "setFieldMarks").length).toBeGreaterThan(0);
  });

  it("VC48-03: reports the map zoom with the view so the scale bar can follow it", async () => {
    const seen: unknown[] = [];
    await mount([pin("ocotillo")], true, { onView: (point: unknown) => seen.push(point) });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "view", lng: -110.94, lat: 31.89, zoom: 18.4, gesture: true }));
    });
    expect(seen.at(-1)).toEqual({ latitude: 31.89, longitude: -110.94, gesture: true, zoom: 18.4 });
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("mapZoom={mapZoom}");
  });

  it("VC48-04: 'Part of the map didn't load' clears when the connection returns and the tiles are retried", async () => {
    const tiles: boolean[] = [];
    await mount([pin("ocotillo")], true, { onTiles: (incomplete: boolean) => tiles.push(incomplete) });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete" }));
    });
    expect(tiles.at(-1)).toBe(true);
    canvas.calls = [];
    await act(async () => {
      canvas.net.forEach((fn) => fn({ isConnected: false, isInternetReachable: false }));
    });
    expect(tiles.at(-1)).toBe(true);
    await act(async () => {
      canvas.net.forEach((fn) => fn({ isConnected: true, isInternetReachable: true }));
    });
    expect(tiles.at(-1)).toBe(false);
    expect(canvas.calls.filter((call) => call.name === "retryTiles").length).toBeGreaterThan(0);
  });
});
