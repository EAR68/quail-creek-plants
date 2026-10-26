import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PhotoGallery } from "@/components/PhotoGallery";

type TouchHandler = (event: TouchSample, manager: { activate: () => void; fail: () => void }) => void;

type TouchSample = {
  numberOfTouches: number;
  numberOfPointers: number;
  allTouches: undefined;
  changedTouches: undefined;
  x: number;
  y: number;
  focalX: number;
  focalY: number;
  scale: number;
  translationX: number;
  translationY: number;
};

type RecordedGesture = {
  kind: string;
  handlers: Record<string, TouchHandler>;
};

const { gestures, host, chain } = vi.hoisted(() => {
  const recorded: RecordedGesture[] = [];

  function host(name: string) {
    return function Host(props: { children?: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) {
      const children = typeof props.children === "function" ? props.children({ pressed: false }) : props.children;
      return createElement(name, null, children);
    };
  }

  function chain(kind: string) {
    const gesture: RecordedGesture = { kind, handlers: {} };
    recorded.push(gesture);
    const api: Record<string, unknown> = {};
    const fluent = () => api;
    for (const name of [
      "numberOfTaps",
      "maxDelay",
      "maxDistance",
      "maxDuration",
      "shouldCancelWhenOutside",
      "withRef",
      "manualActivation",
      "requireExternalGestureToFail",
      "activeOffsetX",
      "activeOffsetY",
      "enabled",
      "onBegin",
      "onStart",
      "onUpdate",
      "onEnd",
      "onFinalize",
    ]) {
      api[name] = fluent;
    }
    for (const name of ["onTouchesDown", "onTouchesMove", "onTouchesUp"]) {
      api[name] = (handler: TouchHandler) => {
        gesture.handlers[name] = handler;
        return api;
      };
    }
    return api;
  }

  return { gestures: recorded, host, chain };
});

vi.mock("react-native", () => {
  return {
    AccessibilityInfo: {
      isReduceMotionEnabled: () => Promise.resolve(false),
      addEventListener: () => ({ remove() {} }),
      announceForAccessibility() {},
    },
    Modal: host("Modal"),
    Platform: { OS: "android", select: (options: { android?: unknown }) => options.android },
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    StatusBar: { currentHeight: 24 },
    StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
    Text: host("Text"),
    View: host("View"),
    useWindowDimensions: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }),
    PixelRatio: { get: () => 1, getFontScale: () => 1 },
  };
});

vi.mock("react-native-reanimated", () => {
  const Animated = {
    View: (props: { children?: ReactNode }) => createElement("Animated.View", null, props.children),
  };
  return {
    __esModule: true,
    default: Animated,
    runOnJS: (fn: (...args: unknown[]) => unknown) => fn,
    useAnimatedStyle: (style: () => unknown) => style(),
    useReducedMotion: () => false,
    useSharedValue: (value: unknown) => ({ value }),
    withSpring: (value: unknown) => value,
  };
});

vi.mock("react-native-gesture-handler", () => {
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
    ScrollView: host("GestureScrollView"),
  };
});

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("@/components/ui", () => ({
  AppText: (props: { children?: ReactNode }) => createElement("AppText", null, props.children),
  AppButton: (props: { label?: string }) => createElement("AppButton", null, props.label),
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: () => createElement("PlantImage"),
}));

const touchNames = ["onTouchesDown", "onTouchesMove", "onTouchesUp"] as const;

function blankTouch(numberOfTouches: number): TouchSample {
  return {
    numberOfTouches,
    numberOfPointers: numberOfTouches,
    allTouches: undefined,
    changedTouches: undefined,
    x: 12,
    y: 18,
    focalX: 12,
    focalY: 18,
    scale: 1,
    translationX: 0,
    translationY: 0,
  };
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("full-size photo gesture callbacks", () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = null;
    gestures.length = 0;
  });

  it("runs the real pan, pinch, and tap callbacks when touch lists are missing", () => {
    act(() => {
      renderer = create(
        createElement(PhotoGallery, {
          photos: [{ file: "lantana_1_shrub.jpg", caption: "Shrub" }],
          plantName: "Lantana",
          plantId: "lantana",
        }),
      );
    });

    const pans = gestures.filter((gesture) => gesture.kind === "Pan");
    const pinches = gestures.filter((gesture) => gesture.kind === "Pinch");
    const taps = gestures.filter((gesture) => gesture.kind === "Tap" && gesture.handlers.onTouchesDown);
    expect(pans.length).toBeGreaterThan(0);
    expect(pinches.length).toBeGreaterThan(0);
    expect(taps.length).toBeGreaterThan(0);

    const manager = { activate() {}, fail() {} };
    for (const gesture of [...pans, ...pinches, ...taps]) {
      for (const name of touchNames) {
        const handler = gesture.handlers[name];
        if (!handler) continue;
        for (const touches of [0, 1, 2]) {
          expect(() => handler(blankTouch(touches), manager)).not.toThrow();
        }
      }
    }
  });
});
