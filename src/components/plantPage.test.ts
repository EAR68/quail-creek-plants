import { readFileSync } from "node:fs";
import { createElement, forwardRef, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as photoViewer from "@/components/photoViewer";
import { captionReverts } from "@/components/photoPager";
import { PHOTO_GESTURE_DEBUG } from "@/components/photoZoom";
import { mapSpotOrder } from "@/data/spotGroups";
import { beginPlantSession } from "@/data/plantSwipe";
import type { PlantView } from "@/data/types";
import PlantDetailScreen from "@/app/plant/[id]";

type GestureHandler = (event: Record<string, unknown>, manager?: { activate: () => void; fail: () => void }) => void;

type RecordedGesture = {
  kind: string;
  handlers: Record<string, GestureHandler>;
};

const { gestures, plants, route, setParams, scrolls, showMe, push } = vi.hoisted(() => {
  (globalThis as { __DEV__?: boolean }).__DEV__ = false;
  return {
    gestures: [] as RecordedGesture[],
    plants: {} as Record<string, PlantView>,
    route: {
      id: "lantana",
      trail: "",
      name: "",
      spot: "",
      permission: "undetermined" as string,
      canAskAgain: true,
      permissionKnown: true,
      latitude: null as number | null,
      longitude: null as number | null,
      fixedAt: null as number | null,
    },
    setParams: vi.fn(),
    scrolls: [] as { kind: string; x: number; animated?: boolean }[],
    showMe: vi.fn(),
    push: vi.fn(),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function scroller(name: string) {
  return forwardRef(function Scroller(
    props: { children?: ReactNode },
    ref: Ref<{ scrollTo: (opts: { x: number; animated?: boolean }) => void }>,
  ) {
    useImperativeHandle(ref, () => ({
      scrollTo(opts: { x: number; animated?: boolean }) {
        scrolls.push({ kind: name, x: opts.x, animated: opts.animated });
      },
    }));
    const { children, ...rest } = props;
    return createElement(name, rest, children);
  });
}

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
  ScrollView: scroller("ScrollView"),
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
  useSharedValue: (value: unknown) => {
    const held = useRef({ value });
    return held.current;
  },
  withSpring: (value: unknown) => value,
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
    ScrollView: scroller("GestureScrollView"),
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
    router: { setParams, back: vi.fn(), push },
    useLocalSearchParams: () => ({ id: route.id, trail: route.trail, name: route.name, spot: route.spot }),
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
  PlantMap: (props: { pins?: { number: number; latitude: number }[] }) =>
    createElement("PlantMap", { pins: props.pins ?? [] }),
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
  useUserLocation: () => ({
    location:
      route.latitude == null || route.longitude == null
        ? null
        : { latitude: route.latitude, longitude: route.longitude },
    phase: "idle",
    permission: route.permission,
    canAskAgain: route.canAskAgain,
    permissionKnown: route.permissionKnown,
    locationFixedAt: route.fixedAt,
    showMe,
    hide() {},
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
    route.spot = "";
    route.permission = "undetermined";
    route.canAskAgain = true;
    route.permissionKnown = true;
    route.latitude = null;
    route.longitude = null;
    route.fixedAt = null;
    showMe.mockClear();
    push.mockClear();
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
    const pans = gestures.filter((gesture) => gesture.kind === "Pan");
    act(() => {
      for (const pan of pans) replayPlantSwipe(pan);
    });
    expect(setParams).not.toHaveBeenCalled();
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
    expect(setParams).toHaveBeenCalledWith({ id: "yucca", yard: "", trail: route.trail, spot: "" });

    setParams.mockClear();
    act(() => {
      previous.props.onPress();
    });
    expect(setParams).toHaveBeenCalledWith({ id: "ocotillo", yard: "", trail: route.trail, spot: "" });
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
    expect(setParams).toHaveBeenCalledWith({ id: "lantana", yard: "", trail: route.trail, spot: "" });
  });

  function withPhotos(id: string, count: number) {
    plants[id].photos = Array.from({ length: count }, (_, photo) => ({
      file: `${id}_${photo}.jpg`,
      caption: `Shot ${photo + 1}`,
    }));
  }

  function pressText(renderer: ReactTestRenderer, text: string): ReactTestInstance {
    const matches = renderer.root.findAll((node) => {
      if (String(node.type) !== "Pressable") return false;
      if (node.props?.accessibilityRole !== "button" || typeof node.props.onPress !== "function") return false;
      const lines: string[] = [];
      const visit = (item: ReactTestInstance) => {
        for (const child of item.children ?? []) {
          if (typeof child === "string") lines.push(child);
          else visit(child);
        }
      };
      visit(node);
      return lines.includes(text);
    });
    expect(matches, text).toHaveLength(1);
    return matches[0];
  }

  function showPlant(id: string) {
    route.id = id;
    act(() => {
      renderer?.update(createElement(PlantDetailScreen));
    });
  }

  it("opens the next plant on photo 1 when the old index is past its photos", () => {
    withPhotos("lantana", 10);
    withPhotos("yucca", 2);
    const page = renderPage();
    act(() => {
      button(page, "View photos of Lantana").props.onPress();
    });
    const nextPhoto = pressText(page, "Next ›");
    act(() => {
      for (let step = 0; step < 8; step += 1) nextPhoto.props.onPress();
    });
    expect(visibleText(page)).toContain("Photo 9 of 10");
    expect(visibleText(page)).toContain("9 of 10");

    scrolls.length = 0;
    const captions: string[] = [];
    const pager = vi.spyOn(photoViewer, "photoPagerLabel").mockImplementation((index: number, count: number) => {
      const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
      const label = `Photo ${place} of ${count}`;
      captions.push(label);
      return label;
    });
    const counter = vi.spyOn(photoViewer, "viewerCounterLabel").mockImplementation((index: number, count: number) => {
      const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
      const label = `${place} of ${count}`;
      captions.push(label);
      return label;
    });
    try {
      showPlant("yucca");
      const lines = visibleText(renderer!);
      expect(lines).toContain("Photo 1 of 2");
      expect(lines).toContain("1 of 2");
      expect(lines).not.toContain("Photo 9 of 2");
      expect(lines).not.toContain("9 of 2");
      expect(captions.filter((label) => label.startsWith("Photo ")).every((label) => label === "Photo 1 of 2")).toBe(true);
      expect(captions.filter((label) => !label.startsWith("Photo ")).every((label) => label === "1 of 2")).toBe(true);
      expect(captionReverts(captions.map(() => 0))).toBe(false);
      expect(scrolls.filter((scroll) => scroll.kind === "ScrollView").some((scroll) => scroll.x === 0 && scroll.animated === false)).toBe(true);
      expect(scrolls.filter((scroll) => scroll.kind === "GestureScrollView").some((scroll) => scroll.x === 0 && scroll.animated === false)).toBe(true);
    } finally {
      pager.mockRestore();
      counter.mockRestore();
    }
  });

  it("resets the full-size viewer when Previous or Next plant opens another plant", () => {
    withPhotos("ocotillo", 4);
    withPhotos("lantana", 10);
    withPhotos("yucca", 2);
    const page = renderPage();
    act(() => {
      button(page, "View photos of Lantana").props.onPress();
    });
    act(() => {
      for (let step = 0; step < 8; step += 1) pressText(page, "Next ›").props.onPress();
    });
    act(() => {
      button(page, "View full size photo of Lantana").props.onPress();
    });
    expect(visibleText(page)).toContain("9 of 10");

    scrolls.length = 0;
    act(() => {
      button(page, "Next plant, Red Yucca").props.onPress();
    });
    showPlant("yucca");
    expect(visibleText(renderer!)).toContain("1 of 2");
    expect(visibleText(renderer!)).toContain("Photo 1 of 2");
    expect(scrolls.some((scroll) => scroll.kind === "GestureScrollView" && scroll.x === 0 && scroll.animated === false)).toBe(true);

    act(() => {
      for (let step = 0; step < 1; step += 1) pressText(renderer!, "Next ›").props.onPress();
    });
    scrolls.length = 0;
    act(() => {
      button(renderer!, "Previous plant, Lantana").props.onPress();
    });
    showPlant("lantana");
    expect(visibleText(renderer!)).toContain("1 of 10");
    expect(visibleText(renderer!)).toContain("Photo 1 of 10");
    expect(scrolls.some((scroll) => scroll.kind === "ScrollView" && scroll.x === 0 && scroll.animated === false)).toBe(true);
    expect(scrolls.some((scroll) => scroll.kind === "GestureScrollView" && scroll.x === 0 && scroll.animated === false)).toBe(true);
  });

  it("renders no gesture debug panel and still logs pinch and double tap", () => {
    expect(PHOTO_GESTURE_DEBUG).toBe(false);
    const page = renderPage();
    act(() => {
      button(page, "View photos of Lantana").props.onPress();
    });
    act(() => {
      button(page, "View full size photo of Lantana").props.onPress();
    });
    expect(visibleText(page)).not.toContain("gesture log");

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const doubleTap = gestures.find((gesture) => gesture.kind === "Tap" && gesture.handlers.onEnd);
      expect(doubleTap).toBeTruthy();
      act(() => {
        doubleTap!.handlers.onEnd?.({ x: 40, y: 50, numberOfPointers: 1 }, { activate() {}, fail() {} });
      });

      const pinch = gestures.find((gesture) => gesture.kind === "Pinch" && gesture.handlers.onFinalize);
      expect(pinch).toBeTruthy();
      act(() => {
        pinch!.handlers.onStart?.({ focalX: 20, focalY: 30, numberOfPointers: 2, scale: 1 }, { activate() {}, fail() {} });
        pinch!.handlers.onUpdate?.({ focalX: 20, focalY: 30, numberOfPointers: 2, scale: 2 }, { activate() {}, fail() {} });
        pinch!.handlers.onFinalize?.({}, { activate() {}, fail() {} });
      });

      const lines = warn.mock.calls.map((call) => String(call[0]));
      expect(lines).toContain("QC.Gesture doubletap step=1 scale=2");
      expect(lines.some((line) => line.startsWith("QC.Gesture pinch scale="))).toBe(true);
      const logged = log.mock.calls.map((call) => String(call[0]));
      expect(logged.some((line) => line.startsWith("pinch ") || line.startsWith("tap ") || line.startsWith("pan "))).toBe(false);
      expect(visibleText(page)).not.toContain("gesture log");
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  it("keeps Previous and Next working while zoomed and the caption on the new photo", () => {
    withPhotos("lantana", 10);
    withPhotos("yucca", 2);
    const page = renderPage();
    act(() => {
      button(page, "View photos of Lantana").props.onPress();
    });
    act(() => {
      button(page, "View full size photo of Lantana").props.onPress();
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const manager = { activate() {}, fail() {} };
    const doubleTap = gestures.find((gesture) => gesture.kind === "Tap" && gesture.handlers.onEnd);
    const pinch = gestures.find((gesture) => gesture.kind === "Pinch" && gesture.handlers.onFinalize);
    const pan = gestures.find((gesture) => gesture.kind === "Pan" && gesture.handlers.onUpdate);
    expect(doubleTap).toBeTruthy();
    expect(pinch).toBeTruthy();
    expect(pan).toBeTruthy();

    function tap() {
      act(() => {
        doubleTap!.handlers.onEnd?.({ x: 160, y: 210, numberOfPointers: 1 }, manager);
      });
    }

    function pinchTo(scale: number) {
      act(() => {
        pinch!.handlers.onStart?.({ focalX: 160, focalY: 210, numberOfPointers: 2, scale: 1 }, manager);
        pinch!.handlers.onUpdate?.({ focalX: 160, focalY: 210, numberOfPointers: 2, scale: 1 }, manager);
        pinch!.handlers.onUpdate?.({ focalX: 160, focalY: 210, numberOfPointers: 2, scale }, manager);
        pinch!.handlers.onFinalize?.({}, manager);
      });
    }

    try {
      tap();
      tap();
      tap();
      tap();
      tap();
      expect(warn.mock.calls.map((call) => String(call[0])).filter((line) => line.startsWith("QC.Gesture doubletap"))).toEqual([
        "QC.Gesture doubletap step=1 scale=2",
        "QC.Gesture doubletap step=2 scale=4",
        "QC.Gesture doubletap step=3 scale=2",
        "QC.Gesture doubletap step=4 scale=1",
        "QC.Gesture doubletap step=1 scale=2",
      ]);

      const viewer = page.root.findAll((node) => String(node.type) === "GestureScrollView");
      expect(viewer).toHaveLength(1);
      expect(viewer[0].props.scrollEnabled).toBe(false);
      expect(viewer[0].props.pagingEnabled).toBe(false);
      act(() => {
        viewer[0].props.onTouchStart?.({ nativeEvent: { pageX: 200, pageY: 40 } });
        viewer[0].props.onTouchEnd?.({ nativeEvent: { pageX: 20, pageY: 42 } });
        pan!.handlers.onTouchesMove?.(
          {
            numberOfTouches: 1,
            numberOfPointers: 1,
            allTouches: [{ x: 80, y: 40 }],
            changedTouches: [{ x: 80, y: 40 }],
          },
          manager,
        );
        pan!.handlers.onUpdate?.({ numberOfPointers: 1, translationX: -80, translationY: 6 }, manager);
      });
      expect(visibleText(page)).toContain("1 of 10");
      expect(visibleText(page)).toContain("Photo 1 of 10");
      expect(visibleText(page)).not.toContain("2 of 10");

      warn.mockClear();
      pinchTo(1.5);
      tap();
      expect(warn.mock.calls.map((call) => String(call[0]))).toContain("QC.Gesture doubletap step=2 scale=4");

      warn.mockClear();
      pinchTo(0.75);
      tap();
      expect(warn.mock.calls.map((call) => String(call[0]))).toContain("QC.Gesture doubletap step=3 scale=2");

      const captions: string[] = [];
      const pager = vi.spyOn(photoViewer, "photoPagerLabel").mockImplementation((index: number, count: number) => {
        const label = `Photo ${index + 1} of ${count}`;
        captions.push(label);
        return label;
      });
      const counter = vi.spyOn(photoViewer, "viewerCounterLabel").mockImplementation((index: number, count: number) => {
        const label = `${index + 1} of ${count}`;
        captions.push(label);
        return label;
      });
      try {
        act(() => {
          pressText(page, "Next").props.onPress();
        });
        expect(visibleText(page)).toContain("Photo 2 of 10");
        expect(visibleText(page)).toContain("2 of 10");
        expect(captions.filter((label) => label.startsWith("Photo ")).every((label) => label === "Photo 2 of 10")).toBe(true);
        expect(captions.filter((label) => !label.startsWith("Photo ")).every((label) => label === "2 of 10")).toBe(true);

        captions.length = 0;
        act(() => {
          button(page, "Next plant, Red Yucca").props.onPress();
        });
        showPlant("yucca");
        const lines = visibleText(page);
        expect(lines).toContain("Photo 1 of 2");
        expect(lines).toContain("1 of 2");
        expect(lines).not.toContain("Photo 2 of 10");
        expect(lines).not.toContain("2 of 10");
        expect(captions.filter((label) => label.startsWith("Photo ")).every((label) => label === "Photo 1 of 2")).toBe(true);
        expect(captions.filter((label) => !label.startsWith("Photo ")).every((label) => label === "1 of 2")).toBe(true);
      } finally {
        pager.mockRestore();
        counter.mockRestore();
      }

      warn.mockClear();
      tap();
      expect(warn.mock.calls.map((call) => String(call[0]))).toContain("QC.Gesture doubletap step=1 scale=2");
      expect(visibleText(page)).toContain("1 of 2");
    } finally {
      warn.mockRestore();
    }
  });

  it("does not substitute another plant when the fact id is missing", () => {
    route.trail = "";
    route.id = "tecoma-orange-jubilee";
    route.name = "Orange Jubilee (Orange Bells)";
    plants.lantana = plant("lantana", "Lantana");
    plants["orange-bells"] = plant("orange-bells", "Orange Bells");
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("Plant not found");
    expect(lines).not.toContain("Lantana");
    expect(lines).not.toContain("Orange Bells");
    expect(lines).not.toContain("Orange Jubilee (Orange Bells)");
  });

  it("does not show Lantana when that id disagrees with the fact name", () => {
    route.trail = "";
    route.id = "lantana";
    route.name = "Orange Jubilee (Orange Bells)";
    plants.lantana = plant("lantana", "Lantana");
    plants["tecoma-orange-jubilee"] = plant("tecoma-orange-jubilee", "Orange Jubilee (Orange Bells)");
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("Plant not found");
    expect(lines).not.toContain("Lantana");
    expect(lines).not.toContain("Orange Jubilee (Orange Bells)");
  });

  function placeOcotillo() {
    plants.ocotillo = {
      ...plant("ocotillo", "Ocotillo"),
      locations: [
        { latitude: 32.5, longitude: -110.94 },
        { latitude: 31.9, longitude: -110.95 },
        { latitude: 31.8927, longitude: -110.9417 },
      ],
    };
    route.id = "ocotillo";
  }

  it("goes back to the pin that opened the plant", () => {
    placeOcotillo();
    route.spot = "2";
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("Ocotillo");
    expect(lines).toContain("Found in 3 spots around Quail Creek");
    expect(lines).toContain("Back to this spot");
    expect(lines).toContain("See where (3 spots)");
    expect(lines).not.toContain("Nearest spot");
    act(() => {
      button(page, "Back to this spot").props.onPress();
    });
    expect(push).toHaveBeenCalledWith({ pathname: "/map", params: { plant: "ocotillo", spot: "2" } });
  });

  it("opens every spot from See where when the plant has two or more", () => {
    placeOcotillo();
    route.permission = "granted";
    route.latitude = 31.9001;
    route.longitude = -110.9501;
    const page = renderPage();
    expect(showMe).not.toHaveBeenCalled();
    expect(visibleText(page)).toContain("See where (3 spots)");
    expect(visibleText(page)).not.toContain("Nearest spot");
    expect(visibleText(page)).not.toContain("Use my location");
    act(() => {
      button(page, "See where (3 spots)").props.onPress();
    });
    expect(push).toHaveBeenCalledWith({ pathname: "/map", params: { plant: "ocotillo", spots: "all" } });
  });

  it("does not ask for location from the plant page", () => {
    placeOcotillo();
    route.permission = "undetermined";
    route.permissionKnown = true;
    const page = renderPage();
    expect(showMe).not.toHaveBeenCalled();
    expect(visibleText(page)).not.toContain("Use my location");
    expect(visibleText(page)).not.toContain("Closest to the clubhouse");
  });

  it("does not repeat a missing road name, and numbers the small map like the big one", () => {
    const locations = [
      { id: "far", latitude: 32.5, longitude: -110.94, pathName: "Far Road" },
      { id: "near", latitude: 31.8927, longitude: -110.9417, note: "A survey note with no road" },
    ];
    plants["red-yucca"] = {
      ...plant("red-yucca", "Red Yucca"),
      locations,
    };
    const ordered = mapSpotOrder(locations, { permissionGranted: false, device: null });
    const unnamed = ordered.find((spot) => spot.id === "near");
    route.id = "red-yucca";
    route.spot = String(unnamed?.number ?? 1);
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain(`📍 You came from Spot ${unnamed?.number}`);
    expect(lines.join("\n")).not.toContain("along Spot");
    expect(lines.join("\n")).not.toContain("near Spot");
    act(() => {
      button(page, "Show Where to find it").props.onPress();
    });
    const map = page.root.findAll((node) => String(node.type) === "PlantMap")[0];
    const pins = (map?.props.pins ?? []) as { number: number; latitude: number }[];
    expect(pins.find((pin) => pin.latitude === 31.8927)?.number).toBe(ordered.find((spot) => spot.id === "near")?.number);
    expect(pins.find((pin) => pin.latitude === 32.5)?.number).toBe(ordered.find((spot) => spot.id === "far")?.number);
    expect(pins.find((pin) => pin.latitude === 31.8927)?.number).toBe(2);
  });

  it("does not speak a clubhouse distance when location is allowed but the fix is stale", () => {
    const locations = [
      { id: "far", latitude: 32.5, longitude: -110.94, pathName: "Far Road" },
      { id: "near", latitude: 31.8927, longitude: -110.9417 },
    ];
    plants["red-yucca"] = {
      ...plant("red-yucca", "Red Yucca"),
      locations,
    };
    route.id = "red-yucca";
    route.permission = "granted";
    route.permissionKnown = true;
    route.latitude = 31.9001;
    route.longitude = -110.9501;
    route.fixedAt = Date.now() - 10 * 60 * 1000;
    const page = renderPage();
    act(() => {
      button(page, "Show Where to find it").props.onPress();
    });
    const map = page.root.findAll((node) => String(node.type) === "PlantMap")[0];
    const pins = (map?.props.pins ?? []) as { latitude: number; accessLabel?: string }[];
    expect(pins.find((pin) => pin.latitude === 31.8927)?.accessLabel).toBe("Red Yucca spot 2");
    expect(pins.find((pin) => pin.latitude === 32.5)?.accessLabel).toBe("Red Yucca spot 1, near Far Road");
  });

  it("opens the full-size viewer from a thumbnail, See photo, and + N more", () => {
    plants.lantana = {
      ...plant("lantana", "Lantana"),
      locations: [{ id: "lane", latitude: 31.89, longitude: -110.94, pathName: "Via Del Oro" }],
      photos: [
        { file: "z-hero.jpg", caption: "Hero shot", locationId: "lane" },
        { file: "a-leaf.jpg", caption: "Leaf", locationId: "lane" },
        { file: "m-stem.jpg", caption: "Stem", locationId: "lane" },
        { file: "b-extra.jpg", caption: "Extra", locationId: "lane" },
      ],
    };
    const page = renderPage();
    const leaf = button(page, "Leaf");
    const box = leaf.props.style;
    const flat = Array.isArray(box) ? Object.assign({}, ...box) : box;
    expect(flat.minHeight ?? flat.height).toBeGreaterThanOrEqual(48);
    expect(flat.minWidth ?? flat.width).toBeGreaterThanOrEqual(48);
    act(() => {
      leaf.props.onPress();
    });
    expect(visibleText(page)).toContain("2 of 4");

    plants.yucca = {
      ...plant("yucca", "Red Yucca"),
      locations: [{ id: "only", latitude: 31.89, longitude: -110.94, pathName: "Patio" }],
      photos: [{ file: "only-hero.jpg", caption: "Only", locationId: "only" }],
    };
    route.id = "yucca";
    act(() => {
      renderer?.update(createElement(PlantDetailScreen));
    });
    const see = button(renderer!, "See photo");
    act(() => {
      see.props.onPress();
    });
    expect(visibleText(renderer!)).toContain("1 of 1");
  });

  it("reopens the same photo after the viewer closes, and View photos still opens the gallery", () => {
    plants.lantana = {
      ...plant("lantana", "Lantana"),
      locations: [
        { id: "only", latitude: 31.89, longitude: -110.94, pathName: "Patio" },
        { id: "lane", latitude: 31.9, longitude: -110.95, pathName: "Via Del Oro" },
      ],
      photos: [
        { file: "z-hero.jpg", caption: "Hero shot", locationId: "only" },
        { file: "a-leaf.jpg", caption: "Leaf", locationId: "lane" },
        { file: "m-stem.jpg", caption: "Stem", locationId: "lane" },
        { file: "b-extra.jpg", caption: "Extra", locationId: "lane" },
      ],
    };
    const page = renderPage();
    function fullSize() {
      const modal = page.root.findAll(
        (node) =>
          String(node.type) === "Modal" &&
          String(node.props?.accessibilityLabel ?? "").startsWith("Full size photo"),
      )[0];
      return modal;
    }
    function closeViewer() {
      act(() => {
        button(page, "Close full size photo").props.onPress();
      });
      expect(fullSize()?.props.visible).toBe(false);
    }
    function reopen(label: string, counter: string) {
      act(() => {
        button(page, label).props.onPress();
      });
      expect(fullSize()?.props.visible).toBe(true);
      expect(visibleText(page)).toContain(counter);
      closeViewer();
      act(() => {
        button(page, label).props.onPress();
      });
      expect(fullSize()?.props.visible).toBe(true);
      expect(visibleText(page)).toContain(counter);
      closeViewer();
    }

    act(() => {
      button(page, "View photos of Lantana").props.onPress();
    });
    expect(visibleText(page)).toContain("Photo 1 of 4");
    expect(fullSize()?.props.visible).toBe(false);
    act(() => {
      button(page, "View full size photo of Lantana").props.onPress();
    });
    expect(fullSize()?.props.visible).toBe(true);
    closeViewer();

    reopen("Leaf", "2 of 4");
    reopen("See photo", "1 of 4");
    reopen("+ 1 more", "4 of 4");
  });

  it("pins the names in the header and lists photos by spot under an About section", () => {
    plants.ocotillo = {
      ...plant("ocotillo", "Ocotillo"),
      scientificName: "Fouquieria splendens",
      summary: "A tall desert plant.",
      locations: [{ id: "a", latitude: 31.89, longitude: -110.94, pathName: "Via Del Oro" }],
      photos: [
        { file: "hero.jpg", caption: "Hero shot", sortOrder: 1, locationId: "a" },
        { file: "two.jpg", caption: "Two", sortOrder: 2, locationId: "a" },
        { file: "three.jpg", caption: "Three", sortOrder: 3, locationId: "a" },
        { file: "four.jpg", caption: "Four", sortOrder: 4, locationId: "a" },
      ],
    };
    route.id = "ocotillo";
    const page = renderPage();
    const text = visibleText(page);
    const joined = text.join("\n");
    expect(text).toContain("‹ Back");
    expect(text).toContain("Ocotillo");
    expect(text).toContain("Fouquieria splendens");
    expect(text).toContain("Photos by spot");
    expect(joined).toContain("1\u00A0spot · 4\u00A0photos");
    expect(text).toContain("Spot 1 · Via Del Oro");
    expect(text).toContain("+ 1 more");
    expect(text).toContain("About");
    expect(text).toContain("A tall desert plant.");
    expect(joined).not.toContain("Hero shot");
  });

  it("shows one See where button for a single spot", () => {
    plants.lantana = {
      ...plant("lantana", "Lantana"),
      locations: [{ latitude: 31.9, longitude: -110.95 }],
    };
    route.id = "lantana";
    const page = renderPage();
    expect(visibleText(page)).toContain("Found in 1 spot around Quail Creek");
    expect(visibleText(page)).toContain("See where");
    expect(visibleText(page)).not.toContain("See all");
    act(() => {
      button(page, "See where").props.onPress();
    });
    expect(push).toHaveBeenCalledWith({ pathname: "/map", params: { plant: "lantana", spot: "1" } });
  });

  it("renders no selectable text, including the body and its parents", () => {
    plants.lantana = {
      ...plant("lantana", "Lantana"),
      summary: "A shrub with clusters of flowers.",
      caution: { level: "caution", summary: "The leaves can bother skin." },
      bloomSeason: "Spring",
      sections: [
        {
          id: "describe",
          group: "description",
          title: "Description",
          body: "DANGER: All parts are poisonous.\n\nThe flowers are small and bright.",
        },
      ],
      sources: [{ title: "UA Campus Arboretum", url: "https://arboretum.arizona.edu/" }],
      locations: [{ latitude: 31.89, longitude: -110.94, note: "By the path" }],
    };
    const page = renderPage();
    const lines = visibleText(page);
    expect(lines).toContain("DANGER");
    expect(lines.some((line) => line.includes("poisonous"))).toBe(true);
    expect(lines).toContain("The flowers are small and bright.");
    const texts = page.root.findAll((node) => String(node.type) === "Text");
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.filter((node) => node.props.selectable === true)).toEqual([]);
    for (const node of texts) {
      let parent = node.parent;
      while (parent) {
        expect(parent.props?.selectable).not.toBe(true);
        parent = parent.parent;
      }
    }
  });
});
