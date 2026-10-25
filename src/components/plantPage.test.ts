import { readFileSync } from "node:fs";
import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { beginPlantSession } from "@/data/plantSwipe";
import type { PlantView } from "@/data/types";
import PlantDetailScreen from "@/app/plant/[id]";

type GestureHandler = (event: Record<string, unknown>, manager?: { activate: () => void; fail: () => void }) => void;

type RecordedGesture = {
  kind: string;
  handlers: Record<string, GestureHandler>;
};

const { gestures, plants, route, setParams } = vi.hoisted(() => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  return {
    gestures: [] as RecordedGesture[],
    plants: {} as Record<string, PlantView>,
    route: { id: "lantana", trail: "", name: "" },
    setParams: vi.fn(),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) {
    const { children, ...rest } = props as { children?: ReactNode | ((state: { pressed: boolean }) => ReactNode) };
    const content = typeof children === "function" ? children({ pressed: false }) : children;
    return createElement(name, rest, content);
  };
}

function chain(kind: string) {
  const gesture: RecordedGesture = { kind, handlers: {} };
  gestures.push(gesture);
  const api: Record<string, unknown> = {};
  const proxy = new Proxy(api, {
    get(_target, prop) {
      if (prop === "then") return undefined;
      if (typeof prop !== "string") return undefined;
      return (...args: unknown[]) => {
        if (prop.startsWith("on") && typeof args[0] === "function") gesture.handlers[prop] = args[0] as GestureHandler;
        return proxy;
      };
    },
  });
  return proxy;
}

vi.mock("react-native", () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: () => Promise.resolve(false),
    addEventListener: () => ({ remove() {} }),
    announceForAccessibility: vi.fn(),
  },
  Linking: { openURL: () => Promise.resolve() },
  Modal: host("Modal"),
  Platform: { OS: "android", select: (options: { android?: unknown }) => options.android },
  Pressable: host("Pressable"),
  RefreshControl: host("RefreshControl"),
  ScrollView: host("ScrollView"),
  StatusBar: { currentHeight: 24 },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
  Text: host("Text"),
  View: host("View"),
  useWindowDimensions: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }),
  PixelRatio: { get: () => 1, getFontScale: () => 1 },
}));

vi.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {
    View: (props: { children?: ReactNode }) => createElement("Animated.View", null, props.children),
  },
  runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
  useAnimatedStyle: (style: () => unknown) => style(),
  useReducedMotion: () => false,
  useSharedValue: (value: unknown) => ({ value }),
  withTiming: (value: unknown) => value,
}));

vi.mock("react-native-gesture-handler", () => {
  const NativeViewGestureHandler = forwardRef(function NativeViewGestureHandler(
    props: { children?: ReactNode },
    ref: Ref<{ handlerTag: number }>,
  ) {
    useImperativeHandle(ref, () => ({ handlerTag: 1 }));
    return createElement("NativeViewGestureHandler", null, props.children);
  });
  return {
    Gesture: {
      Tap: () => chain("Tap"),
      Pinch: () => chain("Pinch"),
      Pan: () => chain("Pan"),
      Exclusive: () => chain("Exclusive"),
      Simultaneous: () => chain("Simultaneous"),
    },
    GestureDetector: host("GestureDetector"),
    GestureHandlerRootView: host("GestureHandlerRootView"),
    NativeViewGestureHandler,
    ScrollView: host("GestureScrollView"),
  };
});

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("expo-router", () => {
  function Stack(props: { children?: ReactNode }) {
    return createElement("Stack", null, props.children);
  }
  Stack.Screen = host("Stack.Screen");
  return {
    router: { setParams, back: vi.fn(), push: vi.fn() },
    useLocalSearchParams: () => ({ id: route.id, trail: route.trail, name: route.name }),
    Stack,
  };
});

vi.mock("expo-web-browser", () => ({
  openBrowserAsync: () => Promise.resolve({ type: "dismiss" }),
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: () => createElement("PlantImage"),
}));

vi.mock("@/components/PlantMap", () => ({
  PlantMap: () => createElement("PlantMap"),
}));

vi.mock("@/state/CatalogProvider", () => ({
  useCatalog: () => ({
    getPlant: (id: string) => plants[id],
    plants: Object.values(plants),
    refreshing: false,
    staging: false,
    savedNote: false,
    refresh: () => Promise.resolve(),
  }),
}));

vi.mock("@/state/AppState", () => ({
  useCatalog: () => ({
    getPlant: (id: string) => plants[id],
    plants: Object.values(plants),
    refreshing: false,
    staging: false,
    savedNote: false,
    refresh: () => Promise.resolve(),
  }),
  useFavorites: () => ({
    isSaved: () => false,
    toggle: () => undefined,
  }),
}));

function plant(id: string, commonName: string): PlantView {
  return {
    id,
    commonName,
    otherNames: [],
    habits: [],
    native: true,
    nativeLabel: "Native",
    dailyFacts: [],
    funFacts: [],
    edible: false,
    attractsWildlife: false,
    lookCloser: [],
    photos: [{ file: `${id}.jpg`, caption: "Habit" }],
    locations: [],
    sections: [],
    sources: [],
  };
}

function visibleText(renderer: ReactTestRenderer): string[] {
  const lines: string[] = [];
  const visit = (node: { children?: unknown[] }) => {
    for (const child of node.children ?? []) {
      if (typeof child === "string") lines.push(child);
      else if (child && typeof child === "object" && "children" in child) visit(child as { children?: unknown[] });
    }
  };
  visit(renderer.root);
  return lines;
}

function button(renderer: ReactTestRenderer, label: string): ReactTestInstance {
  const matches = renderer.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      node.props?.accessibilityRole === "button" &&
      node.props?.accessibilityLabel === label,
  );
  expect(matches).toHaveLength(1);
  return matches[0];
}

function replayPlantSwipe(gesture: RecordedGesture) {
  const manager = { activate() {}, fail() {} };
  const touch = (x: number, y: number) => ({ x, y });
  gesture.handlers.onTouchesDown?.(
    { allTouches: [touch(120, 40)], changedTouches: [touch(120, 40)], numberOfTouches: 1 },
    manager,
  );
  gesture.handlers.onTouchesMove?.(
    {
      allTouches: [touch(20, 42)],
      changedTouches: [touch(20, 42)],
      numberOfTouches: 1,
      translationX: -100,
      translationY: 2,
      velocityX: -1200,
    },
    manager,
  );
  gesture.handlers.onEnd?.(
    { translationX: -100, translationY: 2, velocityX: -1200, numberOfPointers: 1 },
    manager,
  );
}

describe("plant page navigation", () => {
  let renderer: ReactTestRenderer | null = null;

  beforeEach(() => {
    gestures.length = 0;
    setParams.mockClear();
    route.id = "lantana";
    route.name = "";
    plants.ocotillo = plant("ocotillo", "Ocotillo");
    plants.lantana = plant("lantana", "Lantana");
    plants.yucca = plant("yucca", "Red Yucca");
    route.trail = beginPlantSession(["ocotillo", "lantana", "yucca"], "list").token;
  });

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = null;
  });

  function renderPage() {
    act(() => {
      renderer = create(createElement(PlantDetailScreen));
    });
    return renderer!;
  }

  it("does not change plants from a horizontal swipe, and the footer buttons do", () => {
    const page = renderPage();
    const pinches = gestures.filter((gesture) => gesture.kind === "Pinch");
    const pans = gestures.filter((gesture) => gesture.kind === "Pan");
    expect(pinches.length).toBeGreaterThan(0);

    act(() => {
      for (const pan of pans) replayPlantSwipe(pan);
    });
    expect(setParams).not.toHaveBeenCalled();
    expect(pans.length).toBeGreaterThan(0);
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(detail).not.toContain("Gesture.Pan");
    expect(detail).not.toContain("onSwipe");

    const lines = visibleText(page);
    expect(lines).toContain("‹\u00A0Previous plant");
    expect(lines).toContain("Next plant\u00A0›");
    expect(lines).toContain("Plant 2 of 3");

    const previous = button(page, "Previous plant, Ocotillo");
    const next = button(page, "Next plant, Red Yucca");
    expect(previous.props.accessibilityLabel).not.toMatch(/[‹›]/);
    expect(next.props.accessibilityLabel).not.toMatch(/[‹›]/);
    expect(previous.props.accessibilityHint).toBeUndefined();
    expect(next.props.accessibilityHint).toBeUndefined();
    expect(previous.props.accessibilityState).toEqual({ disabled: false });
    expect(next.props.accessibilityState).toEqual({ disabled: false });

    act(() => {
      next.props.onPress();
    });
    expect(setParams).toHaveBeenCalledWith({ id: "yucca", yard: "", trail: route.trail });

    setParams.mockClear();
    act(() => {
      previous.props.onPress();
    });
    expect(setParams).toHaveBeenCalledWith({ id: "ocotillo", yard: "", trail: route.trail });
  });

  it("speaks the end hint on the disabled footer button", () => {
    route.id = "ocotillo";
    const first = renderPage();
    const previous = button(first, "Previous plant");
    const next = button(first, "Next plant, Lantana");
    expect(previous.props.accessibilityHint).toBe("This is the first plant in the list");
    expect(previous.props.accessibilityState).toEqual({ disabled: true });
    expect(next.props.accessibilityHint).toBeUndefined();
    act(() => {
      previous.props.onPress();
    });
    expect(setParams).not.toHaveBeenCalled();

    setParams.mockClear();
    route.id = "yucca";
    act(() => {
      renderer?.update(createElement(PlantDetailScreen));
    });
    const lastPrevious = button(renderer!, "Previous plant, Lantana");
    const lastNext = button(renderer!, "Next plant");
    expect(lastNext.props.accessibilityHint).toBe("This is the last plant in the list");
    expect(lastNext.props.accessibilityState).toEqual({ disabled: true });
    expect(lastPrevious.props.accessibilityHint).toBeUndefined();
    act(() => {
      lastNext.props.onPress();
    });
    expect(setParams).not.toHaveBeenCalled();
    act(() => {
      lastPrevious.props.onPress();
    });
    expect(setParams).toHaveBeenCalledWith({ id: "lantana", yard: "", trail: route.trail });
  });

  it("shows the plant the fact card named when the saved catalog does not have the staging id", () => {
    route.trail = "";
    route.id = "uuid-jubilee";
    route.name = "Orange Jubilee (Orange Bells)";
    plants.lantana = plant("lantana", "Lantana");
    plants["orange-bells"] = plant("orange-bells", "Orange Bells");
    plants["tecoma-orange-jubilee"] = plant("tecoma-orange-jubilee", "Orange Jubilee (Orange Bells)");
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("Orange Jubilee (Orange Bells)");
    expect(lines).not.toContain("Lantana");
    expect(lines).not.toContain("Orange Bells");
    expect(lines).not.toContain("Plant not found");
  });

  it("shows the named plant when a rotated fact id points at Lantana", () => {
    route.trail = "";
    route.id = "lantana";
    route.name = "Orange Jubilee (Orange Bells)";
    plants.lantana = plant("lantana", "Lantana");
    plants["tecoma-orange-jubilee"] = plant("tecoma-orange-jubilee", "Orange Jubilee (Orange Bells)");
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("Orange Jubilee (Orange Bells)");
    expect(lines).not.toContain("Lantana");
  });
});
