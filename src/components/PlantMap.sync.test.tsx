import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MapPinInput } from "@/components/mapHtml";
import { TILE_BANNER_MIN_MS } from "@/components/mapTiles";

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
        centerSpot: record("centerSpot"),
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

import { MAP_READY_TIMEOUT_MS, TILE_RECHECK_MS } from "@/components/mapHealth";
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

  it("VC52-02: on reconnect the failed tiles are asked for at once, and the banner stays until the page says they loaded", async () => {
    const tiles: boolean[] = [];
    await mount([pin("ocotillo")], true, { onTiles: (incomplete: boolean) => tiles.push(incomplete) });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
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
    // Asked again right away, dropping the hung requests too.
    const retries = canvas.calls.filter((call) => call.name === "retryTiles");
    expect(retries.length).toBeGreaterThan(0);
    expect(retries.at(-1)?.args).toEqual([true]);
    // Not cleared yet: the tiles have not loaded.
    expect(tiles.at(-1)).toBe(true);
    // The banner has been up past its minimum (VC54-04), so tiles-ready clears it at once.
    const later = Date.now() + TILE_BANNER_MIN_MS + 1;
    const clock = vi.spyOn(Date, "now").mockReturnValue(later);
    try {
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "tiles-ready" }));
      });
    } finally {
      clock.mockRestore();
    }
    expect(tiles.at(-1)).toBe(false);
  });

  it("VC54-08: a page that says it stopped painting is rebuilt (like opening and closing Field check), at most twice", async () => {
    await mount([pin("ocotillo")]);
    const before = canvas.mounts;
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "paint-stalled", reason: "no-frame" }));
      });
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
        canvas.onMessage?.(JSON.stringify({ type: "ready" }));
      });
    }
    expect(canvas.mounts - before).toBe(2);
  });

  it("VC54-08 (vc56): an in-place new canvas buffer is logged as 'QC.Map reload buffer-realloc' and never rebuilds the page", async () => {
    await mount([pin("ocotillo")]);
    const before = canvas.mounts;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "paint-repair", reason: "buffer-realloc" }));
      });
      expect(canvas.mounts - before).toBe(0);
      expect(warn.mock.calls.map((call) => String(call[0]))).toContain("QC.Map reload buffer-realloc");
    } finally {
      warn.mockRestore();
    }
  });

  it("VC54-08 (vc56): a dead first buffer is checked at map load and cured with a new canvas buffer, not a context loss", async () => {
    const { buildMapHtml } = await import("@/components/mapHtml");
    const html = buildMapHtml([pin("ocotillo")] as never);
    const loaded = html.slice(html.indexOf("function markLoaded("), html.indexOf("function announce("));
    expect(loaded).toContain("checkPaint(true)");
    expect(html).toContain("function reallocBuffer()");
    expect(html).toContain('reason: "buffer-realloc"');
    expect(html).not.toContain("context-restore");
  });

  it("VC54-08 (vc56): the page never makes a throw-away WebGL context, and samples the canvas on screen terms", async () => {
    const { buildMapHtml } = await import("@/components/mapHtml");
    const html = buildMapHtml([pin("ocotillo")] as never);
    const probe = html.slice(html.indexOf("function webglAvailable()"), html.indexOf("const STYLE_URL"));
    expect(probe).not.toMatch(/getContext\(/);
    expect(html).toContain("drawImage(canvas");
    expect(html).not.toContain("gl.readPixels(");
  });

  it("VC54-03: Done in Field check while offline keeps the loaded page (no rebuild, no 'map needs internet'); back online the resident page is built", async () => {
    const pins = [pin("ocotillo")];
    const tree = await mount(pins, true);
    const fieldHtml = canvas.htmls.at(-1)!;
    expect(fieldHtml).toContain("fieldChipLayout()");
    await act(async () => {
      canvas.net.forEach((fn) => fn({ isConnected: false, isInternetReachable: false }));
    });
    canvas.calls = [];
    await act(async () => {
      tree.update(createElement(PlantMap, { pins, fieldCheck: false, fallbackMode: "parent" }));
    });
    // Same page, told at runtime that Field check is off.
    expect(canvas.htmls.at(-1)).toBe(fieldHtml);
    expect(canvas.calls.some((call) => call.name === "setFieldCheck" && call.args[0] === false)).toBe(true);
    await act(async () => {
      canvas.net.forEach((fn) => fn({ isConnected: true, isInternetReachable: true }));
    });
    expect(canvas.htmls.at(-1)).not.toBe(fieldHtml);
    expect(canvas.htmls.at(-1)).toContain("labelLayout(false)");
  });

  it("VC54-04: a quick tiles-ready keeps the banner up until it has been readable for 8 s, and a new failure cancels the clear", async () => {
    vi.useFakeTimers();
    try {
      const tiles: boolean[] = [];
      await mount([pin("ocotillo")], true, { onTiles: (incomplete: boolean) => tiles.push(incomplete) });
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      });
      await act(async () => {
        vi.advanceTimersByTime(500);
        canvas.onMessage?.(JSON.stringify({ type: "tiles-ready" }));
      });
      expect(tiles.at(-1)).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(TILE_BANNER_MIN_MS - 1000);
      });
      expect(tiles.at(-1)).toBe(true);
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
      expect(tiles.at(-1)).toBe(false);
      // Again, but the tiles fail before the clear: the banner stays.
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      });
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "tiles-ready" }));
        canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
      });
      await act(async () => {
        vi.advanceTimersByTime(TILE_BANNER_MIN_MS + 1000);
      });
      expect(tiles.at(-1)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("VC52-03: only tile failures count as 'Part of the map didn't load'; a glyph fetch failing offline does not", async () => {
    const seen: [boolean, boolean | undefined][] = [];
    await mount([pin("ocotillo")], true, { onTiles: (incomplete: boolean, failed?: boolean) => seen.push([incomplete, failed]) });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "glyph" }));
    });
    expect(seen.at(-1)).toEqual([true, false]);
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "tiles" }));
    });
    expect(seen.at(-1)).toEqual([true, true]);
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("tilesMissing={mapAvailable && tilesIncomplete && tilesFailed}");
  });

  it("VC49-01: a group list from the page carries each spot, and Field check routes it to its own spot list", async () => {
    const got: unknown[][] = [];
    await mount([pin("ocotillo")], true, { onCluster: (...args: unknown[]) => got.push(args) });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "cluster", ids: ["mesquite", "lantana"], spots: [{ id: "mesquite", number: 1 }, { id: "lantana", number: 2 }] }));
    });
    expect(got.at(-1)).toEqual([["mesquite", "lantana"], [{ id: "mesquite", number: 1 }, { id: "lantana", number: 2 }]]);
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const handler = screen.slice(screen.indexOf("onCluster={(ids"), screen.indexOf("selectedId={selectedId}"));
    expect(handler).toContain("if (fieldCheck) {");
    expect(handler).toContain("fieldRef.current?.showGroup(");
  });

  it("VC49-05: a reload keeps the view the person had, not the page's own first framing", async () => {
    await mount([pin("ocotillo"), pin("lantana")]);
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "view", lng: -110.9401, lat: 31.8952, zoom: 18.2, gesture: true }));
    });
    canvas.calls = [];
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "webgl-lost" }));
    });
    // The new page frames all the pins first and says so before it is ready.
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "view", lng: -110.945, lat: 31.893, zoom: 15, gesture: false }));
      canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
      canvas.onMessage?.(JSON.stringify({ type: "ready" }));
    });
    const restore = canvas.calls.filter((call) => call.name === "restoreView");
    expect(restore.at(-1)?.args).toEqual([-110.9401, 31.8952, 18.2]);
  });

  it("VC49-05: a page that loads but never finishes setting up is reloaded, keeping the view", async () => {
    vi.useFakeTimers();
    try {
      await mount([pin("ocotillo"), pin("lantana")]);
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "view", lng: -110.9401, lat: 31.8952, zoom: 18.2, gesture: true }));
      });
      canvas.calls = [];
      const mountsBefore = canvas.mounts;
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "webgl-lost" }));
      });
      // The reloaded page gets its style but setup hangs: map-loaded, never ready.
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
      });
      const afterFirst = canvas.mounts;
      expect(afterFirst, `before ${mountsBefore}`).toBeGreaterThan(mountsBefore);
      await act(async () => {
        vi.advanceTimersByTime(MAP_READY_TIMEOUT_MS + 100);
      });
      expect(canvas.mounts).toBeGreaterThan(afterFirst);
      await act(async () => {
        canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
        canvas.onMessage?.(JSON.stringify({ type: "ready" }));
      });
      expect(canvas.calls.filter((call) => call.name === "restoreView").at(-1)?.args).toEqual([-110.9401, 31.8952, 18.2]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("VC49-05: while part of the map is missing on a connection that stays 'online', the tiles are asked for again", async () => {
    vi.useFakeTimers();
    try {
      await mount([pin("ocotillo")]);
      for (let i = 0; i < 3; i += 1) {
        await act(async () => {
          canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
        });
      }
      canvas.calls = [];
      await act(async () => {
        vi.advanceTimersByTime(TILE_RECHECK_MS + 100);
      });
      expect(canvas.calls.some((call) => call.name === "retryTiles")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("VC50-02: re-rendering with the same pin data posts nothing to the page while idle", async () => {
    const make = () => [pin("ocotillo", { numbered: true, checked: true }), pin("lantana", { numbered: true })];
    const tree = await mount(make(), true);
    canvas.calls = [];
    for (let i = 0; i < 50; i += 1) {
      await act(async () => {
        tree.update(createElement(PlantMap, { pins: make(), fieldCheck: true, fallbackMode: "parent" }));
      });
    }
    const posts = canvas.calls.filter((call) => call.name === "setFieldMarks" || call.name === "setPins");
    expect(posts).toHaveLength(0);
    await act(async () => {
      tree.update(createElement(PlantMap, { pins: [pin("ocotillo", { numbered: true }), pin("lantana", { numbered: true })], fieldCheck: true, fallbackMode: "parent" }));
    });
    expect(canvas.calls.filter((call) => call.name === "setFieldMarks")).toHaveLength(1);
  });

  it("VC50-03: 'Part of the map didn't load' clears when the page reloads, without an offline flip", async () => {
    const onTiles = vi.fn();
    await mount([pin("ocotillo")], false, { onTiles });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "tiles-incomplete", reason: "stalled" }));
    });
    expect(onTiles).toHaveBeenLastCalledWith(true, true);
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "webgl-lost" }));
    });
    await act(async () => {
      canvas.onMessage?.(JSON.stringify({ type: "map-loaded" }));
      canvas.onMessage?.(JSON.stringify({ type: "ready" }));
    });
    expect(onTiles).toHaveBeenLastCalledWith(false);
  });

  it("VC50-04/05: in Field check a spot is centered in the visible map at the current zoom, not with a stale zoom", async () => {
    const tree = await mount([pin("ocotillo")], true);
    canvas.calls = [];
    await act(async () => {
      tree.update(createElement(PlantMap, { pins: [pin("ocotillo")], fieldCheck: true, fallbackMode: "parent", centerRequest: { latitude: 31.8937, longitude: -110.9434, token: 1 } }));
    });
    expect(canvas.calls.filter((call) => call.name === "restoreView")).toHaveLength(0);
    expect(canvas.calls.find((call) => call.name === "centerSpot")?.args).toEqual([-110.9434, 31.8937, false]);
  });
});
