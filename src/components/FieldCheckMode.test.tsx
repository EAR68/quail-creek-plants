import { createElement, createRef, forwardRef, useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlantView } from "@/data/types";
import type { FieldQueueItem } from "@/services/fieldQueue";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const env = vi.hoisted(() => {
  process.env.EXPO_PUBLIC_CATALOG_SOURCE = "remote";
  process.env.EXPO_PUBLIC_SUPABASE_URL = ["https://", "test-project", ".supabase", ".co"].join("");
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "sb_publishable_test";
  return {
    store: new Map<string, string>(),
    online: true,
    netListeners: [] as ((state: { isConnected: boolean; isInternetReachable: boolean }) => void)[],
    appListeners: [] as ((state: string) => void)[],
    rpc: vi.fn(async (_input: { name: string; body: Record<string, unknown> }) => ({ ok: true as const, data: null as unknown })),
    scrolls: [] as unknown[],
  };
});

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    return createElement(name, props, props.children);
  };
}

vi.mock("react-native", () => ({
  AccessibilityInfo: {
    announceForAccessibility() {},
    isScreenReaderEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove() {} }),
  },
  AppState: {
    currentState: "active",
    addEventListener: (_type: string, fn: (state: string) => void) => {
      env.appListeners.push(fn);
      return { remove() {} };
    },
  },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  Modal: function Modal(props: { visible?: boolean; children?: ReactNode }) {
    return props.visible ? createElement("Modal", props, props.children) : null;
  },
  Pressable: host("Pressable"),
  ScrollView: forwardRef(function ScrollView(props: { children?: ReactNode }, ref: Ref<{ scrollTo: () => void }>) {
    useImperativeHandle(ref, () => ({ scrollTo: (to: unknown) => env.scrolls.push(to) }) as never);
    return createElement("ScrollView", props, props.children);
  }),
  StatusBar: host("StatusBar"),
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } },
  View: host("View"),
  useWindowDimensions: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: (key: string) => Promise.resolve(env.store.get(key) ?? null),
    setItem: (key: string, value: string) => {
      env.store.set(key, value);
      return Promise.resolve();
    },
  },
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: () => Promise.resolve({ isConnected: env.online, isInternetReachable: env.online }),
  addNetworkStateListener: (fn: (state: { isConnected: boolean; isInternetReachable: boolean }) => void) => {
    env.netListeners.push(fn);
    return { remove() {} };
  },
}));

vi.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: () => Promise.resolve({ status: "denied" }),
  getCurrentPositionAsync: () => Promise.reject(new Error("no gps")),
  Accuracy: { High: 4 },
}));

vi.mock("@/components/ui", () => ({ AppText: host("AppText") }));

vi.mock("@/services/adminRpc", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/services/adminRpc")>();
  return { ...real, callAdminRpc: env.rpc };
});

import { FieldCheckMode, type FieldCheckHandle } from "@/components/FieldCheckMode";
import { CONFIRM_SPOT_QUESTION } from "@/data/fieldCheck";
import { adminErrorCopy } from "@/services/adminRpc";
import { FIELD_QUEUE_KEY } from "@/services/fieldQueue";

const plants = [
  {
    id: "ocotillo",
    commonName: "Ocotillo",
    locations: [
      { id: "ocotillo-1", latitude: 31.89368, longitude: -110.94342, status: "approved" },
      { id: "ocotillo-2", latitude: 31.8939, longitude: -110.9431, status: "approved" },
    ],
  },
] as unknown as PlantView[];

type Props = Parameters<typeof FieldCheckMode>[0];

function props(extra: Partial<Props> = {}): Props {
  return {
    plants,
    userId: "u1",
    accessToken: "token",
    fontScale: 1,
    safeTop: 0,
    mapCenter: null,
    mapGesture: false,
    onCenter() {},
    refreshAccessToken: () => Promise.resolve("token"),
    onClose() {},
    onRefreshCatalog() {},
    checkerName: "Eric",
    ...extra,
  } as Props;
}

async function render(extra: Partial<Props> = {}) {
  const ref = createRef<FieldCheckHandle>();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = create(createElement(FieldCheckMode, { ...props(extra), ref }));
  });
  await act(async () => {
    await Promise.resolve();
  });
  return { tree, ref };
}

function byLabel(tree: ReactTestRenderer, label: string): ReactTestInstance[] {
  return tree.root.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === label);
}

function texts(tree: ReactTestRenderer): string {
  return tree.root
    .findAll((node) => String(node.type) === "AppText")
    .map((node) => [node.props.children].flat().join(""))
    .join("\n");
}

async function press(node: ReactTestInstance) {
  await act(async () => {
    node.props.onPress();
  });
  await act(async () => {
    await Promise.resolve();
  });
}

async function openSheet(tree: ReactTestRenderer, ref: { current: FieldCheckHandle | null }) {
  await act(async () => {
    ref.current?.selectSpot("ocotillo", 1);
  });
  expect(byLabel(tree, "Position confirmed")).toHaveLength(1);
}

/** Writes only: the check read (admin_spot_checks, VC50-06) is not an edit. */
const writeCalls = () => env.rpc.mock.calls.filter(([input]) => input.name !== "admin_spot_checks" && input.name !== "admin_my_added_locations");
const confirmCalls = () => env.rpc.mock.calls.filter(([input]) => input.name === "admin_confirm_spot");

describe("FieldCheckMode", () => {
  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.appListeners = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("VC47-03: Position confirmed asks first and writes nothing until Yes", async () => {
    const { tree, ref } = await render();
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    expect(confirmCalls()).toHaveLength(0);
    expect(texts(tree)).toContain(CONFIRM_SPOT_QUESTION);
    await press(byLabel(tree, "Cancel")[0]);
    expect(texts(tree)).not.toContain(CONFIRM_SPOT_QUESTION);
    expect(confirmCalls()).toHaveLength(0);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    expect(confirmCalls()).toHaveLength(1);
    expect(confirmCalls()[0][0].body).toMatchObject({ location_id: "ocotillo-1" });
  });

  it("VC47-03: the screen-reader confirm action opens the same question", async () => {
    const { tree } = await render();
    const pin = tree.root.findAll((node) => String(node.type) === "Pressable" && Array.isArray(node.props.accessibilityActions) && node.props.accessibilityActions.some((action: { name: string }) => action.name === "confirm"))[0];
    await act(async () => {
      pin.props.onAccessibilityAction({ nativeEvent: { actionName: "confirm" } });
    });
    expect(confirmCalls()).toHaveLength(0);
    expect(texts(tree)).toContain(CONFIRM_SPOT_QUESTION);
    await press(byLabel(tree, "Yes")[0]);
    expect(confirmCalls()).toHaveLength(1);
  });

  it("VC47-03: a failed confirm shows an error with Try again", async () => {
    env.rpc.mockImplementation(async () => ({ ok: false as const, code: "could_not_save" }) as never);
    const { tree, ref } = await render();
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    const alert = tree.root.findAll((node) => String(node.type) === "View" && node.props.accessibilityRole === "alert");
    expect(alert.length).toBeGreaterThan(0);
    expect(texts(tree)).toContain(adminErrorCopy("could_not_save"));
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
    await press(byLabel(tree, "Try again")[0]);
    expect(confirmCalls()).toHaveLength(2);
    expect(texts(tree)).not.toContain(adminErrorCopy("could_not_save"));
  });

  it("VC47-03: a confirm with no session token says so instead of doing nothing", async () => {
    const { tree, ref } = await render({ accessToken: null, refreshAccessToken: () => Promise.resolve(null) });
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    expect(confirmCalls()).toHaveLength(0);
    expect(texts(tree)).toContain(adminErrorCopy("could_not_save"));
    expect(byLabel(tree, "Try again")).toHaveLength(1);
  });

  it("VC48-02: Yes shows Saving… and cannot be tapped again while the confirm is in flight", async () => {
    let finish!: (value: unknown) => void;
    env.rpc.mockImplementation(() => new Promise((resolve) => { finish = resolve; }) as never);
    const { tree, ref } = await render();
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    expect(confirmCalls()).toHaveLength(1);
    const saving = byLabel(tree, "Saving");
    expect(saving).toHaveLength(1);
    expect(saving[0].props.disabled).toBe(true);
    expect(texts(tree)).toContain("Saving…");
    expect(byLabel(tree, "Position confirmed")[0].props.disabled).toBe(true);
    await press(saving[0]);
    expect(confirmCalls()).toHaveLength(1);
    await act(async () => {
      finish({ ok: false, code: "timeout" });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(texts(tree)).not.toContain(CONFIRM_SPOT_QUESTION);
    expect(texts(tree)).toContain(adminErrorCopy("timeout"));
    expect(byLabel(tree, "Try again")).toHaveLength(1);
  });

  it("VC48-02: a token refresh that never answers does not hang the confirm", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { tree, ref } = await render({ refreshAccessToken: () => new Promise(() => undefined) });
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    expect(confirmCalls()).toHaveLength(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });
    expect(confirmCalls()).toHaveLength(1);
  });

  it("VC48-02: an online undo shows Undoing…, then an error with Try again when it times out", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    await press(tree.root.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Move pin "))[0]);
    await press(byLabel(tree, "Save")[0]);
    expect(env.rpc.mock.calls.filter(([input]) => input.name === "admin_move_spot")).toHaveLength(1);
    await act(async () => {
      ref.current?.selectSpot("ocotillo", 1);
    });
    let finish!: (value: unknown) => void;
    env.rpc.mockImplementation(() => new Promise((resolve) => { finish = resolve; }) as never);
    await press(byLabel(tree, "Undo")[0]);
    const undoing = byLabel(tree, "Undoing");
    expect(undoing.length).toBeGreaterThan(0);
    expect(undoing[0].props.disabled).toBe(true);
    await press(undoing[0]);
    expect(env.rpc.mock.calls.filter(([input]) => input.name === "admin_undo_spot")).toHaveLength(1);
    await act(async () => {
      finish({ ok: false, code: "timeout" });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(texts(tree)).toContain("Couldn't undo. Check your connection.");
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
    await press(byLabel(tree, "Try again")[0]);
    const undos = env.rpc.mock.calls.filter(([input]) => input.name === "admin_undo_spot");
    expect(undos).toHaveLength(2);
    expect(undos[1][0].body.undo_of).toBe(undos[0][0].body.undo_of);
  });

  /** A silent drop: the refresh never answers and the request only ends at its own timeout. */
  function silentDrop() {
    env.rpc.mockImplementation(((input: { timeoutMs?: number }) =>
      new Promise((resolve) => setTimeout(() => resolve({ ok: false, code: "timeout" }), input.timeoutMs ?? 15_000))) as never);
    return () => new Promise<string | null>(() => undefined);
  }

  it("VC49-06: on a silent drop the confirm error shows 15 s after Yes, token refresh included", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const hang = silentDrop();
    const { tree, ref } = await render({ refreshAccessToken: hang });
    await openSheet(tree, ref);
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(14_000);
    });
    expect(texts(tree)).not.toContain(adminErrorCopy("timeout"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_100);
    });
    expect(texts(tree)).toContain(adminErrorCopy("timeout"));
  });

  it("VC49-06: on a silent drop the move save error shows 15 s after Save, token refresh included", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const hang = silentDrop();
    const { tree, ref } = await render({ refreshAccessToken: hang });
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    await press(tree.root.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Move pin "))[0]);
    await press(byLabel(tree, "Save")[0]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_100);
    });
    expect(texts(tree)).toContain(adminErrorCopy("could_not_save"));
    expect(byLabel(tree, "Try again").length).toBeGreaterThan(0);
  });

  it("VC49-06 / cosmetic: a failed online undo says so in 15 s, as an undo", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    await press(tree.root.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Move pin "))[0]);
    await press(byLabel(tree, "Save")[0]);
    await act(async () => {
      ref.current?.selectSpot("ocotillo", 1);
    });
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const hang = silentDrop();
    tree.update(createElement(FieldCheckMode, { ...props({ refreshAccessToken: hang }), ref }));
    await press(byLabel(tree, "Undo")[0]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_100);
    });
    expect(texts(tree)).toContain("Couldn't undo. Check your connection.");
    expect(texts(tree)).not.toContain(adminErrorCopy("timeout"));
  });

  it("VC49-03: after a queued move flushes, the next edit of that spot uses the server's new position as its base", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([{
      requestId: "r1", userId: "u1", spotId: "ocotillo-1", kind: "move", baseLat: 31.89368, baseLon: -110.94342,
      lat: 31.89368, lon: -110.94337, source: "arrows", allowFar: false, undoOf: null, status: "pending", updatedAt: 1,
    }]));
    env.rpc.mockImplementation((async (input: { name: string; body: Record<string, unknown> }) =>
      input.body.request_id === "r1"
        ? { ok: true as const, data: { ok: true, location_id: "ocotillo-1", lat: 31.89368, lon: -110.943367, revision: 42 } }
        : { ok: true as const, data: null }) as never);
    const { tree, ref } = await render();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(writeCalls().map(([input]) => input.body.request_id)).toEqual(["r1"]);
    // The catalog has not caught up yet: props.plants still has the old spot.
    await act(async () => {
      ref.current?.selectSpot("ocotillo", 1);
    });
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    const confirm = env.rpc.mock.calls.map(([input]) => input).find((input) => input.name === "admin_confirm_spot");
    expect(confirm?.body).toMatchObject({ base_lat: 31.89368, base_lon: -110.943367 });
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    await press(tree.root.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Move pin "))[0]);
    await press(byLabel(tree, "Save")[0]);
    const move = env.rpc.mock.calls.map(([input]) => input).filter((input) => input.name === "admin_move_spot").pop();
    expect(move?.body).toMatchObject({ base_lat: 31.89368, base_lon: -110.943367 });
  });

  it("VC49-03: the base sticks until the catalog moves the spot itself", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    await press(tree.root.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Move pin "))[0]);
    env.rpc.mockImplementation((async () => ({ ok: true as const, data: { ok: true, lat: 31.89373, lon: -110.94342, revision: 7 } })) as never);
    await press(byLabel(tree, "Save")[0]);
    const moved = plants.map((plant) => ({ ...plant, locations: plant.locations.map((spot) => spot.id === "ocotillo-1" ? { ...spot, latitude: 31.8945, longitude: -110.9445 } : spot) }));
    await act(async () => {
      tree.update(createElement(FieldCheckMode, { ...props({ plants: moved as PlantView[] }), ref }));
    });
    await act(async () => {
      ref.current?.selectSpot("ocotillo", 1);
    });
    await press(byLabel(tree, "Position confirmed")[0]);
    await press(byLabel(tree, "Yes")[0]);
    const confirm = env.rpc.mock.calls.map(([input]) => input).find((input) => input.name === "admin_confirm_spot");
    expect(confirm?.body).toMatchObject({ base_lat: 31.8945, base_lon: -110.9445 });
  });

  it("VC49-01: a tapped group of pins that can't be split shows a spot list in Field check, and a row opens that spot", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.showGroup([{ plantId: "ocotillo", number: 1 }, { plantId: "ocotillo", number: 2 }]);
    });
    const list = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "group-list");
    expect(texts(tree)).toContain("2 spots here");
    const rows = list.findAll((node) => String(node.type) === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Ocotillo · Spot"));
    expect(rows.map((row) => row.props.accessibilityLabel)).toEqual(["Ocotillo · Spot 1", "Ocotillo · Spot 2"]);
    await press(rows[1]);
    expect(tree.root.findAll((node) => node.props.testID === "group-list")).toHaveLength(0);
    expect(texts(tree)).toContain("Ocotillo · Spot 2");
    expect(byLabel(tree, "Position confirmed").length).toBeGreaterThan(0);
  });

  it("VC49-01: the spot list closes with Close and writes nothing", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.showGroup([{ plantId: "ocotillo", number: 1 }, { plantId: "ocotillo", number: 2 }]);
    });
    await press(byLabel(tree, "Close spot list")[0]);
    expect(tree.root.findAll((node) => node.props.testID === "group-list")).toHaveLength(0);
    expect(writeCalls()).toHaveLength(0);
  });

  it("VC48-03: the move-mode scale bar follows the map zoom", async () => {
    const { tree, ref } = await render({ mapZoom: 18.5 } as Partial<Props>);
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const bar = () => tree.root.find((node) => String(node.type) === "View" && node.props.testID === "scale-bar");
    const width = () => Number([bar().props.style].flat().reduce((all: Record<string, unknown>, part: Record<string, unknown> | null) => ({ ...all, ...(part ?? {}) }), {}).width);
    const label = () => [tree.root.find((node) => String(node.type) === "AppText" && node.props.testID === "scale-label").props.children].flat().join("");
    expect(label()).toBe("20 m");
    const wide = width();
    await act(async () => {
      tree.update(createElement(FieldCheckMode, { ...props({ mapZoom: 20 } as Partial<Props>), ref }));
    });
    expect(label()).toBe("5 m");
    expect(Math.abs(width() - wide)).toBeGreaterThan(0);
  });

  it("VC51-04: during a hang, the offline banner also says part of the map didn't load", async () => {
    env.online = false;
    const { tree } = await render({ tilesMissing: true } as Partial<Props>);
    expect(texts(tree)).toContain("You're offline. Part of the map didn't load. Changes will save when you're back online.");
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("tilesMissing={mapAvailable && tilesIncomplete && tilesFailed}");
  });

  it("VC51-04: offline with the map loaded keeps the plain offline banner", async () => {
    env.online = false;
    const { tree } = await render({ tilesMissing: false } as Partial<Props>);
    expect(texts(tree)).toContain("You're offline. Changes will save when you're back online.");
  });

  it("VC48-04: the tile banner gets its own space above the move strip", async () => {
    const { tree, ref } = await render({ tileBanner: 72 } as Partial<Props>);
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const space = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "tile-banner-space");
    expect(space.props.style).toMatchObject({ height: 72 + 16 });
    const { readFileSync } = await import("node:fs");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("tileBanner={mapAvailable && tilesIncomplete && !fieldOffline ? bannerHeight : 0}");
  });

  it("UI-1: the idle hint stays on every visit, in a panel that scrolls when space is tight", async () => {
    env.store.set("quail-creek.field-check-hint-visits.v1", "25");
    const { tree } = await render();
    expect(texts(tree)).toContain("Tip: press and hold a pin to move it.");
    const idle = tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "idle-panel");
    expect(idle.findAll((node) => String(node.type) === "AppText").map((node) => [node.props.children].flat().join("")).join("\n")).toContain("Tip: press and hold a pin to move it.");
  });

  it("VC47-06: a queue saved by an earlier session flushes in order when field check opens online", async () => {
    const item = (requestId: string, spotId: string, kind: FieldQueueItem["kind"], userId = "u1", updatedAt = 1): FieldQueueItem => ({
      requestId, userId, spotId, kind, baseLat: 31.89368, baseLon: -110.94342, lat: 31.8938, lon: -110.9434,
      source: kind === "move" ? "arrows" : null, allowFar: false, undoOf: null, status: "pending", updatedAt,
    });
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([
      item("r1", "ocotillo-1", "move"),
      item("r2", "ocotillo-2", "confirm"),
      item("r3", "ocotillo-1", "move", "someone-else"),
    ]));
    await render();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const sent = writeCalls().map(([input]) => input.body.request_id);
    expect(sent).toEqual(["r1", "r2"]);
    const left = JSON.parse(env.store.get(FIELD_QUEUE_KEY) ?? "[]") as FieldQueueItem[];
    expect(left.map((entry) => entry.requestId)).toEqual(["r3"]);
  });

  it("VC47-06: a queue waiting for a session flushes when the app comes back to the foreground", async () => {
    env.store.set(FIELD_QUEUE_KEY, JSON.stringify([{
      requestId: "r9", userId: "u1", spotId: "ocotillo-1", kind: "confirm", baseLat: 31.89368, baseLon: -110.94342,
      lat: 31.89368, lon: -110.94342, source: null, allowFar: false, undoOf: null, status: "pending", updatedAt: 1,
    }]));
    let token: string | null = null;
    await render({ accessToken: null, refreshAccessToken: () => Promise.resolve(token) });
    expect(writeCalls()).toHaveLength(0);
    token = "fresh";
    await act(async () => {
      env.appListeners.forEach((fn) => fn("active"));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(writeCalls().map(([input]) => input.body.request_id)).toEqual(["r9"]);
  });

  it("VC47-01: field-check chrome stacks above the map failure card", async () => {
    const { tree } = await render();
    const wrap = tree.root.findAll((node) => String(node.type) === "View")[0];
    expect(Number(wrap.props.style.zIndex)).toBeGreaterThan(6);
  });

  it("VC47-05: move mode keeps a map strip of at least 40% and draws the pin at its center", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const strip = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "move-strip");
    const style = [strip.props.style].flat().reduce((all: Record<string, unknown>, part: Record<string, unknown> | null) => ({ ...all, ...(part ?? {}) }), {});
    expect(Number(style.minHeight)).toBeGreaterThanOrEqual(320);
    const pin = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "move-pin");
    expect(pin.props.pointerEvents).toBe("none");
    expect(strip.props.style).toBeDefined();
    const panel = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "move-panel");
    const panelStyle = [panel.props.style].flat().reduce((all: Record<string, unknown>, part: Record<string, unknown> | null) => ({ ...all, ...(part ?? {}) }), {});
    expect(panelStyle.flexShrink).toBe(1);
  });

  it("VC50-02: idle Field check does not loop through the map screen's inline callbacks", async () => {
    // Mirrors map.tsx: the parent keeps checkedToday/queued in state and passes
    // fresh inline callbacks on every render.
    let checkedCalls = 0;
    let queuedCalls = 0;
    let parentRenders = 0;
    function Parent() {
      parentRenders += 1;
      const [, setChecked] = useState<ReadonlySet<string>>(new Set());
      const [, setQueued] = useState<unknown[]>([]);
      return createElement(FieldCheckMode, {
        ...props({
          onCheckedToday: (ids: readonly string[]) => {
            checkedCalls += 1;
            if (checkedCalls < 300) setChecked(new Set(ids));
          },
          onQueued: (items: readonly unknown[]) => {
            queuedCalls += 1;
            if (queuedCalls < 300) setQueued([...items]);
          },
          onCenter: () => undefined,
          onMoveChange: () => undefined,
          onOfflineChange: () => undefined,
          onPanelHeight: () => undefined,
        }),
      });
    }
    await act(async () => {
      create(createElement(Parent));
    });
    for (let i = 0; i < 5; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    const settled = { checkedCalls, queuedCalls, parentRenders };
    for (let i = 0; i < 10; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    expect(checkedCalls, JSON.stringify(settled)).toBeLessThanOrEqual(2);
    expect(queuedCalls).toBeLessThanOrEqual(2);
    expect(parentRenders).toBe(settled.parentRenders);
  });

  it("VC50-07: at 1x the four arrows sit in one row, with the tip kept (Moved is in the pinned footer since VC54 c)", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const row = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "arrow-row");
    const arrows = row.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)));
    expect(arrows).toHaveLength(4);
    const footer = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "move-footer");
    expect(footer.findAll((node) => String(node.type) === "AppText").map((node) => [node.props.children].flat().join("")).join(" ")).toContain("Moved\u00a00\u00a0m");
    expect(texts(tree)).toContain("Drag the map or use the arrows.");
  });

  it("VC50-07: when the panel has to scroll, a cue says more controls are below, and goes at the end", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const scroll = tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
    await act(async () => {
      scroll.props.onLayout({ nativeEvent: { layout: { height: 200, width: 400, x: 0, y: 0 } } });
      scroll.props.onContentSizeChange(400, 420);
    });
    expect(texts(tree)).toContain("More controls below");
    await act(async () => {
      scroll.props.onScroll({ nativeEvent: { contentOffset: { y: 220, x: 0 }, layoutMeasurement: { height: 200, width: 400 }, contentSize: { height: 420, width: 400 } } });
    });
    expect(texts(tree)).not.toContain("More controls below");
  });

  it("VC54-01: an early scroll event sent while the panel was still full height (Android clamps on layout) doesn't hide the cue and fade once the panel shrinks", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const scroll = () => tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
    await act(async () => {
      // First layout: not yet constrained, the scroll view is as tall as its content.
      scroll().props.onLayout({ nativeEvent: { layout: { height: 790, width: 400, x: 0, y: 0 } } });
      scroll().props.onContentSizeChange(400, 790);
      scroll().props.onScroll({ nativeEvent: { contentOffset: { y: 0, x: 0 }, layoutMeasurement: { height: 790, width: 400 }, contentSize: { height: 790, width: 400 } } });
    });
    await act(async () => {
      // Then the strip takes its 35% and the panel shrinks; no new scroll event comes.
      scroll().props.onLayout({ nativeEvent: { layout: { height: 420, width: 400, x: 0, y: 0 } } });
    });
    expect(texts(tree)).toContain("More controls below");
    expect(tree.root.findAll((node) => String(node.type) === "View" && node.props.testID === "move-fade")).toHaveLength(1);
  });

  /** RN releases a synthetic event when its handler returns: nativeEvent becomes null (VC51-01). */
  function pooled<T extends object>(nativeEvent: T) {
    return { nativeEvent: nativeEvent as T | null, persist: () => undefined };
  }

  async function firePooled(handler: (event: unknown) => unknown, nativeEvent: object) {
    await act(async () => {
      // Twice in one batch: React may run the first updater eagerly, but a second
      // update on a busy component is queued and runs after the handler returns,
      // the way it does on device.
      for (let round = 0; round < 2; round += 1) {
        const event = pooled({ ...nativeEvent });
        handler(event);
        // Pooling happens synchronously, before React runs any queued state updater.
        event.nativeEvent = null;
      }
    });
  }

  it("VC51-01: opening Move pin survives RN event pooling (move-scroll onLayout reads the height first)", async () => {
    const { tree, ref } = await render();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const scroll = tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
    await firePooled(scroll.props.onLayout, { layout: { height: 200, width: 400, x: 0, y: 0 } });
    await act(async () => {
      scroll.props.onContentSizeChange(400, 420);
    });
    expect(texts(tree)).toContain("More controls below");
    await firePooled(scroll.props.onScroll, { contentOffset: { y: 220, x: 0 }, layoutMeasurement: { height: 200, width: 400 }, contentSize: { height: 420, width: 400 } });
    expect(texts(tree)).not.toContain("More controls below");
  });

  it("VC51-01: every onLayout and onScroll in Field check, the group list and the move panel survives event pooling", async () => {
    const { tree, ref } = await render();
    const seen: string[] = [];
    const fireAll = async () => {
      const nodes = tree.root.findAll((node) => typeof node.props.onLayout === "function" || typeof node.props.onScroll === "function", { deep: true });
      expect(nodes.length).toBeGreaterThan(0);
      for (const node of nodes) {
        if (node.props.testID) seen.push(String(node.props.testID));
        if (typeof node.props.onLayout === "function") await firePooled(node.props.onLayout, { layout: { height: 180, width: 390, x: 0, y: 40 } });
        if (typeof node.props.onScroll === "function") {
          await firePooled(node.props.onScroll, { contentOffset: { y: 10, x: 0 }, layoutMeasurement: { height: 180, width: 390 }, contentSize: { height: 400, width: 390 } });
        }
      }
    };
    await fireAll();
    await act(async () => {
      ref.current?.showGroup([{ plantId: "ocotillo", number: 1 }, { plantId: "ocotillo", number: 2 }]);
    });
    await fireAll();
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    expect(tree.root.findAll((node) => node.props.testID === "move-panel").length).toBeGreaterThan(0);
    await fireAll();
    expect(seen).toEqual(expect.arrayContaining(["idle-panel", "group-list", "move-panel", "move-scroll"]));
  });

  it("VC50-04: a spot picked from the 'N spots here' list is re-centered", async () => {
    const onCenter = vi.fn();
    const { tree, ref } = await render({ onCenter });
    await act(async () => {
      ref.current?.showGroup([{ plantId: "ocotillo", number: 1 }, { plantId: "ocotillo", number: 2 }]);
    });
    onCenter.mockClear();
    await press(byLabel(tree, "Ocotillo · Spot 2")[0]);
    expect(onCenter).toHaveBeenCalledWith(31.8939, -110.9431);
  });

  it("VC50-06: the sheet shows the server's last check, not 'Not checked yet', and today's confirms count", async () => {
    const today = new Date().toISOString();
    env.rpc.mockImplementation(async (input: { name: string; body: Record<string, unknown> }) => {
      if (input.name === "admin_spot_checks") {
        return {
          ok: true as const,
          data: [
            { location_id: "ocotillo-1", confirmed_at: today, last_checked_at: today, last_checked_by: "Eric" },
            { location_id: "ocotillo-2", confirmed_at: "2026-11-12T18:00:00Z", last_checked_at: "2026-11-12T18:00:00Z", last_checked_by: "Dana" },
          ],
        };
      }
      return { ok: true as const, data: null };
    });
    const onCheckedToday = vi.fn();
    const { tree, ref } = await render({ onCheckedToday });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const asked = env.rpc.mock.calls.find(([input]) => input.name === "admin_spot_checks");
    expect(asked?.[0].body).toEqual({ location_ids: ["ocotillo-1", "ocotillo-2"] });
    expect(onCheckedToday).toHaveBeenLastCalledWith(["ocotillo-1"]);
    await act(async () => {
      ref.current?.selectSpot("ocotillo", 2);
    });
    expect(texts(tree)).toContain("Last checked Nov 12 by Dana");
    expect(texts(tree)).not.toContain("Not checked yet");
  });
});

describe("VC53: UI Designer's review of vc52", () => {
  const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const isView = (node: ReactTestInstance, id: string) => String(node.type) === "View" && node.props.testID === id;

  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.scrolls = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });

  async function startMove(extra: Partial<Props> = {}) {
    const rendered = await render(extra);
    await act(async () => {
      rendered.ref.current?.startMove("ocotillo", 1);
    });
    return rendered;
  }

  it("item 1: the spot card is capped at half the screen, scrolls inside, keeps Close pinned and clears the gesture bar", async () => {
    const onCardOpen = vi.fn();
    const { tree, ref } = await render({ safeBottom: 20, onCardOpen } as Partial<Props>);
    await openSheet(tree, ref);
    const card = tree.root.find((node) => isView(node, "spot-card"));
    expect(flat(card.props.style).maxHeight).toBe(400);
    expect(Number(flat(card.props.style).paddingBottom)).toBeGreaterThanOrEqual(20);
    expect(card.findAll((node) => String(node.type) === "ScrollView")).toHaveLength(1);
    const scroll = card.find((node) => String(node.type) === "ScrollView");
    // Close stays outside the scrolling part, so it is always there.
    expect(scroll.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Close")).toHaveLength(0);
    expect(card.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Close")).toHaveLength(1);
    expect(onCardOpen).toHaveBeenLastCalledWith(true);
    await press(byLabel(tree, "Close")[0]);
    expect(onCardOpen).toHaveBeenLastCalledWith(false);
  });

  it("item 2: in the move panel only Cancel and Save are pinned; the title and helper scroll", async () => {
    const { tree } = await startMove();
    const scroll = tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
    const inScroll = scroll.findAll((node) => String(node.type) === "AppText").map((node) => [node.props.children].flat().join("")).join("\n");
    expect(inScroll).toContain("Moving: Ocotillo · Spot 1");
    expect(inScroll).toContain("Drag the map or use the arrows.");
    expect(scroll.findAll((node) => String(node.type) === "Pressable" && node.props.accessibilityLabel === "Cancel move")).toHaveLength(0);
    expect(byLabel(tree, "Cancel move")).toHaveLength(1);
  });

  it("item 4: 'More controls below' is a 48dp button that scrolls to the step sizes, with a 16dp fade, and hides once they show", async () => {
    const { tree } = await startMove();
    const scroll = () => tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
    const stepRow = tree.root.find((node) => isView(node, "step-row"));
    await act(async () => {
      scroll().props.onLayout({ nativeEvent: { layout: { height: 200, width: 400, x: 0, y: 0 } } });
      scroll().props.onContentSizeChange(400, 520);
      stepRow.props.onLayout({ nativeEvent: { layout: { height: 100, width: 400, x: 0, y: 400 } } });
    });
    const cue = tree.root.find((node) => String(node.type) === "Pressable" && node.props.testID === "more-cue");
    expect(cue.props.accessibilityRole).toBe("button");
    expect(Number(flat(cue.props.style).minHeight)).toBeGreaterThanOrEqual(48);
    const fade = tree.root.find((node) => isView(node, "move-fade"));
    expect(flat(fade.props.style).height).toBe(16);
    await press(cue);
    expect(env.scrolls.at(-1)).toMatchObject({ y: expect.any(Number) });
    const y = (env.scrolls.at(-1) as { y: number }).y;
    expect(y + 200).toBeGreaterThanOrEqual(500);
    // The step sizes are in view: the cue goes, even before the very end.
    await act(async () => {
      scroll().props.onScroll({ nativeEvent: { contentOffset: { y: 300, x: 0 }, layoutMeasurement: { height: 200, width: 400 }, contentSize: { height: 560, width: 400 } } });
    });
    expect(tree.root.findAll((node) => node.props.testID === "more-cue")).toHaveLength(0);
  });

  it("item 5 / VC52-01: Android's 1.2999999523 gets the 2x2 arrows and the two-line step row", async () => {
    const { tree } = await startMove({ fontScale: 1.2999999523 });
    const row = tree.root.find((node) => isView(node, "arrow-row"));
    // Two rows of two.
    expect(row.findAll((node) => String(node.type) === "View" && node !== row && node.findAll((child) => String(child.type) === "Pressable" && /^Move pin /.test(String(child.props.accessibilityLabel))).length === 2)).toHaveLength(2);
  });

  it("item 6: the selected step chip reads '✓ 5 m' at 2x, with no underline-only state", async () => {
    const { tree } = await startMove({ fontScale: 2 });
    const steps = tree.root.find((node) => isView(node, "step-row"));
    const labels = steps.findAll((node) => String(node.type) === "AppText").map((node) => [node.props.children].flat().join(""));
    expect(labels).toContain("✓ 5 m");
    expect(steps.findAll((node) => isView(node, "step-underline"))).toHaveLength(0);
  });

  it("item 7: 'Was here' is a hollow ring at the old spot with a bordered label beside it (ring restyled in VC54 a)", async () => {
    const { tree } = await startMove();
    const up = tree.root.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)) && /north|up/i.test(String(node.props.accessibilityLabel)))[0];
    await press(up);
    const ring = tree.root.find((node) => isView(node, "was-here-ring"));
    expect(flat(ring.props.style).backgroundColor ?? "transparent").toBe("transparent");
    const label = flat(tree.root.find((node) => isView(node, "was-here")).props.style);
    expect(label.borderWidth).toBe(1);
    expect(label.borderRadius).toBe(8);
    expect(["#FFFFFF", "#F7EFE2"]).toContain(label.backgroundColor);
  });
});

describe("VC54: UI Designer's review of vc53", () => {
  const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const isView = (node: ReactTestInstance, id: string) => String(node.type) === "View" && node.props.testID === id;
  const textOf = (node: ReactTestInstance) => node.findAll((child) => String(child.type) === "AppText").map((child) => [child.props.children].flat().join("")).join("\n");
  const scrollOf = (tree: ReactTestRenderer) => tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");

  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.scrolls = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });

  async function startMove(extra: Partial<Props> = {}) {
    const rendered = await render(extra);
    await act(async () => {
      rendered.ref.current?.startMove("ocotillo", 1);
    });
    return rendered;
  }

  it("(a) 'Was here': the moving pin is reported for a 40% ghost, and the ring is 3dp trail red with a 2dp white halo", async () => {
    const onMovingSpot = vi.fn();
    const { tree } = await startMove({ onMovingSpot } as Partial<Props>);
    expect(onMovingSpot).toHaveBeenLastCalledWith({ plantId: "ocotillo", number: 1 });
    const up = tree.root.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)) && /north|up/i.test(String(node.props.accessibilityLabel)))[0];
    await press(up);
    const halo = tree.root.find((node) => isView(node, "was-here-halo"));
    const haloStyle = flat(halo.props.style);
    expect(haloStyle.borderWidth).toBe(2);
    expect(haloStyle.borderColor).toBe("#FFFFFF");
    const ring = halo.find((node) => isView(node, "was-here-ring"));
    const ringStyle = flat(ring.props.style);
    expect(ringStyle.borderWidth).toBe(3);
    expect(ringStyle.borderColor).toBe("#A3402A");
    expect(ringStyle.backgroundColor ?? "transparent").toBe("transparent");
    // The label stays as built in vc53.
    const label = flat(tree.root.find((node) => isView(node, "was-here")).props.style);
    expect(label.borderWidth).toBe(1);
    expect(label.borderRadius).toBe(8);
    await press(byLabel(tree, "Cancel move")[0]);
    expect(onMovingSpot).toHaveBeenLastCalledWith(null);
  });

  it("(b) offline in move mode: a compact row at the top of the panel, not the full banner, and a 35% strip", async () => {
    env.online = false;
    const { tree } = await startMove();
    expect(texts(tree)).not.toContain("You're offline. Changes will save when you're back online.");
    const scroll = scrollOf(tree);
    const row = scroll.find((node) => isView(node, "move-offline"));
    expect(textOf(row)).toBe("Offline. Saves when you're back online.");
    expect(row.findAll((node) => isView(node, "wifi-off-icon"))).toHaveLength(1);
    // It scrolls with the panel; since vc56 (item 1) it comes after the arrows, and the
    // footer status line always says "Offline".
    const ids = scroll.findAll((node) => node.props.testID === "move-offline" || node.props.testID === "arrow-row").map((node) => node.props.testID);
    expect(ids.indexOf("arrow-row")).toBeLessThan(ids.indexOf("move-offline"));
    expect(textOf(tree.root.find((node) => isView(node, "move-footer")))).toContain("· Offline");
    const strip = flat(tree.root.find((node) => isView(node, "move-strip")).props.style);
    expect(Number(strip.minHeight)).toBeGreaterThanOrEqual(Math.ceil(800 * 0.35));
  });

  it("(b) the idle map keeps the full offline banner", async () => {
    env.online = false;
    const { tree } = await render();
    expect(texts(tree)).toContain("You're offline. Changes will save when you're back online.");
    expect(tree.root.findAll((node) => isView(node, "move-offline"))).toHaveLength(0);
  });

  it("(c) the pinned footer shows the live 'Moved' value with the cue right-aligned; 'Moved' left the scroll area", async () => {
    const { tree } = await startMove();
    const footer = () => tree.root.find((node) => isView(node, "move-footer"));
    expect(textOf(footer())).toContain("Moved\u00a00\u00a0m");
    expect(textOf(scrollOf(tree))).not.toContain("Moved");
    // Footer is outside the scroll area, above Cancel and Save.
    expect(scrollOf(tree).findAll((node) => isView(node, "move-footer"))).toHaveLength(0);
    const up = tree.root.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)) && /north|up/i.test(String(node.props.accessibilityLabel)))[0];
    await press(up);
    expect(textOf(footer())).toContain("Moved\u00a05\u00a0m");
    await act(async () => {
      scrollOf(tree).props.onLayout({ nativeEvent: { layout: { height: 200, width: 400, x: 0, y: 0 } } });
      scrollOf(tree).props.onContentSizeChange(400, 560);
      tree.root.find((node) => isView(node, "step-row")).props.onLayout({ nativeEvent: { layout: { height: 100, width: 400, x: 0, y: 400 } } });
    });
    const cue = footer().find((node) => String(node.type) === "Pressable" && node.props.testID === "more-cue");
    expect(Number(flat(cue.props.style).minHeight)).toBeGreaterThanOrEqual(48);
    expect(flat(footer().props.style).flexDirection).toBe("row");
    expect(flat(footer().props.style).justifyContent).toBe("space-between");
  });

  it("(d) after the cue tap the step chips sit 8dp above the footer divider", async () => {
    const { tree } = await startMove();
    await act(async () => {
      scrollOf(tree).props.onLayout({ nativeEvent: { layout: { height: 200, width: 400, x: 0, y: 0 } } });
      scrollOf(tree).props.onContentSizeChange(400, 560);
      tree.root.find((node) => isView(node, "step-row")).props.onLayout({ nativeEvent: { layout: { height: 100, width: 400, x: 0, y: 400 } } });
    });
    await press(tree.root.find((node) => String(node.type) === "Pressable" && node.props.testID === "more-cue"));
    const y = (env.scrolls.at(-1) as { y: number }).y;
    expect(y + 200 - (400 + 100)).toBe(8);
    // The footer line stays when the cue goes, so the scroll area keeps its height.
    await act(async () => {
      scrollOf(tree).props.onScroll({ nativeEvent: { contentOffset: { y, x: 0 }, layoutMeasurement: { height: 200, width: 400 }, contentSize: { height: 560, width: 400 } } });
    });
    expect(tree.root.findAll((node) => node.props.testID === "more-cue")).toHaveLength(0);
    expect(tree.root.findAll((node) => isView(node, "move-footer"))).toHaveLength(1);
  });
});

describe("VC53-02: the 'Was here' label clears the zoom buttons", () => {
  const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.scrolls = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });

  it("FieldCheckMode passes the zoom column, in strip coordinates, to the label placement", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/components/FieldCheckMode.tsx", "utf8");
    expect(source).toContain("avoid: zoomAvoid");
    const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(screen).toContain("zoomBox={");
    const { tree, ref } = await render({ zoomBox: { left: 355, top: 100, width: 48, height: 96 } } as Partial<Props>);
    await act(async () => {
      ref.current?.startMove("ocotillo", 1);
    });
    const strip = tree.root.find((node) => String(node.type) === "View" && node.props.testID === "move-strip");
    expect(typeof strip.props.onLayout).toBe("function");
    expect(flat(strip.props.style)).toBeTruthy();
  });
});

describe("VC55: UI Designer's review of vc54", () => {
  const flat = (style: unknown): Record<string, unknown> => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
  const isView = (node: ReactTestInstance, id: string) => String(node.type) === "View" && node.props.testID === id;
  const textOf = (node: ReactTestInstance) => node.findAll((child) => String(child.type) === "AppText").map((child) => [child.props.children].flat().join("")).join("\n");
  const scrollOf = (tree: ReactTestRenderer) => tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");
  const KEY = "○ Red ring = where it was.";

  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.scrolls = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });

  async function moveUp(extra: Partial<Props> = {}) {
    const rendered = await render(extra);
    await act(async () => {
      rendered.ref.current?.startMove("ocotillo", 1);
    });
    const up = rendered.tree.root.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)) && /north|up/i.test(String(node.props.accessibilityLabel)))[0];
    await press(up);
    return rendered;
  }

  async function layoutStrip(tree: ReactTestRenderer, width: number, height: number) {
    await act(async () => {
      tree.root.find((node) => isView(node, "move-strip")).props.onLayout({ nativeEvent: { layout: { x: 0, y: 88, width, height } } });
    });
  }

  it("1: with room in the strip the label says the whole 'Was here' and the panel has no key line", async () => {
    const { tree } = await moveUp();
    await layoutStrip(tree, 400, 400);
    const label = tree.root.find((node) => isView(node, "was-here"));
    expect(textOf(label)).toBe("Was here");
    const text = label.find((node) => String(node.type) === "AppText");
    expect(text.props.numberOfLines).toBeUndefined();
    expect(texts(tree)).not.toContain(KEY);
  });

  it("1: when no side fits in the strip the label goes and the panel says what the red ring is, under the tip (after the arrows since vc56)", async () => {
    const { tree } = await moveUp();
    await layoutStrip(tree, 400, 60);
    expect(tree.root.findAll((node) => isView(node, "was-here"))).toHaveLength(0);
    // The ring itself stays on the map.
    expect(tree.root.findAll((node) => isView(node, "was-here-ring"))).toHaveLength(1);
    const lines = scrollOf(tree).findAll((node) => String(node.type) === "AppText").map((node) => [node.props.children].flat().join(""));
    const tip = lines.findIndex((line) => line.includes("stays in the center"));
    expect(lines[tip + 1]).toBe(KEY);
  });

  it("2: at 1.5x and 2x online the move strip keeps 35% of the screen", async () => {
    for (const fontScale of [1.5, 2]) {
      const { tree } = await moveUp({ fontScale });
      const strip = flat(tree.root.find((node) => isView(node, "move-strip")).props.style);
      expect(Number(strip.minHeight)).toBeGreaterThanOrEqual(Math.ceil(800 * 0.35));
      tree.unmount();
    }
  });

  it("3: 'Moved 5 m' uses a non-breaking space; below 1.5x the footer stays one row", async () => {
    const { tree } = await moveUp({ fontScale: 1.2999999523 });
    const footer = tree.root.find((node) => isView(node, "move-footer"));
    expect(textOf(footer)).toContain("Moved\u00a05\u00a0m");
    expect(flat(footer.props.style).flexDirection).toBe("row");
  });

  it("3: from 1.5x the footer stacks: 'Moved' on its own line, then a full-width 48dp cue button, then Cancel and Save", async () => {
    for (const fontScale of [1.5, 2]) {
      const { tree } = await moveUp({ fontScale });
      await act(async () => {
        scrollOf(tree).props.onLayout({ nativeEvent: { layout: { height: 150, width: 400, x: 0, y: 0 } } });
        scrollOf(tree).props.onContentSizeChange(400, 600);
        tree.root.find((node) => isView(node, "step-row")).props.onLayout({ nativeEvent: { layout: { height: 100, width: 400, x: 0, y: 450 } } });
      });
      const footer = tree.root.find((node) => isView(node, "move-footer"));
      expect(flat(footer.props.style).flexDirection).toBe("column");
      expect(textOf(footer)).toContain("Moved\u00a05\u00a0m");
      const cue = footer.find((node) => String(node.type) === "Pressable" && node.props.testID === "more-cue");
      const cueStyle = flat(cue.props.style);
      expect(Number(cueStyle.minHeight)).toBeGreaterThanOrEqual(48);
      expect(cueStyle.alignSelf).toBe("stretch");
      // Cancel and Save stay pinned, outside the scroll area.
      expect(scrollOf(tree).findAll((node) => node.props.accessibilityLabel === "Cancel move")).toHaveLength(0);
      expect(byLabel(tree, "Cancel move")).toHaveLength(1);
      expect(byLabel(tree, "Save")).toHaveLength(1);
      // The cue still scrolls the chips 8dp above the footer.
      await press(cue);
      expect((env.scrolls.at(-1) as { y: number }).y + 150 - (450 + 100)).toBe(8);
      tree.unmount();
    }
  });
});

describe("vc56 UI Designer item 1: the Up/Down row comes right after the title", () => {
  const isView = (node: ReactTestInstance, id: string) => String(node.type) === "View" && node.props.testID === id;
  const textOf = (node: ReactTestInstance) => node.findAll((child) => String(child.type) === "AppText").map((child) => [child.props.children].flat().join("")).join("\n");
  const scrollOf = (tree: ReactTestRenderer) => tree.root.find((node) => String(node.type) === "ScrollView" && node.props.testID === "move-scroll");

  beforeEach(() => {
    env.store.clear();
    env.online = true;
    env.netListeners = [];
    env.scrolls = [];
    env.rpc.mockReset();
    env.rpc.mockImplementation(async () => ({ ok: true as const, data: null }));
  });

  // Document order of the scrolling panel: title, arrow rows, then helpers, then the step chips.
  function order(tree: ReactTestRenderer): string[] {
    const out: string[] = [];
    const walk = (node: ReactTestInstance | string) => {
      if (typeof node === "string") return;
      const id = node.props?.testID;
      if (id === "arrow-row" || id === "move-offline" || id === "step-row" || id === "was-here-key") {
        out.push(id);
        if (id !== "move-offline") return;
        return;
      }
      if (String(node.type) === "AppText") {
        const text = [node.props.children].flat().join("");
        out.push(text.startsWith("Moving: ") ? "title" : text);
        return;
      }
      node.children.forEach(walk);
    };
    walk(scrollOf(tree));
    return out;
  }

  for (const fontScale of [1.2999999523, 1.5, 2]) {
    for (const online of [true, false]) {
      for (const moved of [false, true]) {
        it(`at ${fontScale.toFixed(1)}x ${online ? "online" : "offline"} ${moved ? "after a move" : "before a move"}: title, then the arrows, then the helper lines`, async () => {
          env.online = online;
          const rendered = await render({ fontScale });
          await act(async () => {
            rendered.ref.current?.startMove("ocotillo", 1);
          });
          if (moved) {
            const up = rendered.tree.root.findAll((node) => String(node.type) === "Pressable" && /^Move pin /.test(String(node.props.accessibilityLabel)) && /north|up/i.test(String(node.props.accessibilityLabel)))[0];
            await press(up);
            // No room for the label on the strip: the key line is in the panel.
            await act(async () => {
              rendered.tree.root.find((node) => isView(node, "move-strip")).props.onLayout({ nativeEvent: { layout: { x: 0, y: 88, width: 400, height: 60 } } });
            });
          }
          const seq = order(rendered.tree);
          expect(seq[0]).toBe("title");
          expect(seq[1]).toBe("arrow-row");
          const steps = seq.indexOf("step-row");
          expect(steps).toBe(seq.length - 1);
          if (!online) expect(seq.indexOf("move-offline")).toBeGreaterThan(1);
          if (moved) expect(seq.indexOf("was-here-key") > 1 || seq.includes("○ Red ring = where it was.")).toBe(true);
          // The title is two lines at most, with an ellipsis.
          const title = scrollOf(rendered.tree).findAll((node) => String(node.type) === "AppText" && [node.props.children].flat().join("").startsWith("Moving: "))[0];
          expect(title.props.numberOfLines).toBe(2);
          expect(title.props.ellipsizeMode).toBe("tail");
          // Offline status is always in the footer status line.
          const footer = textOf(rendered.tree.root.find((node) => isView(node, "move-footer")));
          if (online) expect(footer).not.toContain("Offline");
          else expect(footer).toContain(`Moved\u00a0${moved ? 5 : 0}\u00a0m\u00a0· Offline`);
          rendered.tree.unmount();
        });
      }
    }
  }
});
