import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import FavoritesScreen from "@/app/(tabs)/favorites";
import type { PlantView } from "@/data/types";

const { savedIds, catalogPlants } = vi.hoisted(() => ({
  savedIds: [] as string[],
  catalogPlants: {} as Record<string, PlantView>,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    const { children, ...rest } = props;
    return createElement(name, rest, children);
  };
}

vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (options: { android?: unknown }) => options.android },
  Pressable: host("Pressable"),
  RefreshControl: host("RefreshControl"),
  ScrollView: forwardRef(function ScrollView(props: { children?: ReactNode }, ref: Ref<{ scrollTo: () => void }>) {
    useImperativeHandle(ref, () => ({ scrollTo() {} }));
    return createElement("ScrollView", props, props.children);
  }),
  StatusBar: { currentHeight: 24 },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
  Text: host("Text"),
  View: host("View"),
  useWindowDimensions: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }),
  PixelRatio: { get: () => 1, getFontScale: () => 1 },
}));

vi.mock("react-native-gesture-handler", () => ({
  NativeViewGestureHandler: forwardRef(function NativeViewGestureHandler(
    props: { children?: ReactNode },
    ref: Ref<{ handlerTag: number }>,
  ) {
    useImperativeHandle(ref, () => ({ handlerTag: 1 }));
    return createElement("NativeViewGestureHandler", null, props.children);
  }),
}));

vi.mock("react-native-reanimated", () => ({
  useReducedMotion: () => false,
}));

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("expo-router", () => ({
  router: { push: vi.fn() },
  useFocusEffect: () => undefined,
  Link: host("Link"),
}));

vi.mock("expo-image", () => ({
  Image: host("Image"),
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: () => null,
}));

vi.mock("@/state/CatalogProvider", () => ({
  useCatalog: () => ({
    getPlant: (id: string) => catalogPlants[id],
    plants: Object.values(catalogPlants),
    ready: true,
    refreshing: false,
    staging: false,
    savedNote: false,
    refresh: () => Promise.resolve(),
  }),
}));

vi.mock("@/state/AppState", () => ({
  useCatalog: () => ({
    getPlant: (id: string) => catalogPlants[id],
    plants: Object.values(catalogPlants),
    ready: true,
    refreshing: false,
    staging: false,
    savedNote: false,
    refresh: () => Promise.resolve(),
  }),
  useFavorites: () => ({
    ids: savedIds,
    isSaved: (id: string) => savedIds.includes(id),
    toggle: () => undefined,
  }),
  useUserLocation: () => ({ location: null }),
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
    lookCloser: [{ months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], prompt: "Look at the new growth." }],
    photos: [{ file: `${id}.jpg`, caption: "Habit" }],
    locations: [],
    sections: [],
    sources: [],
  };
}

function textLines(renderer: ReactTestRenderer): string[] {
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

function rowIds(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAll((node) => String(node.type) === "View" && typeof node.props?.testID === "string" && String(node.props.testID).startsWith("plant-row-"))
    .map((node) => String(node.props.testID).replace("plant-row-", ""));
}

describe("saved list", () => {
  let renderer: ReactTestRenderer | null = null;

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = null;
    savedIds.splice(0, savedIds.length);
    for (const id of Object.keys(catalogPlants)) delete catalogPlants[id];
  });

  function renderSaved() {
    act(() => {
      renderer = create(createElement(FavoritesScreen));
    });
    return renderer!;
  }

  it("renders exactly the saved plants and nothing else", () => {
    catalogPlants.lantana = plant("lantana", "Lantana");
    catalogPlants.ocotillo = plant("ocotillo", "Ocotillo");
    catalogPlants.yucca = plant("yucca", "Red Yucca");

    const empty = renderSaved();
    expect(rowIds(empty)).toEqual([]);
    const emptyLines = textLines(empty);
    expect(emptyLines.join(" ")).toContain("You have not saved a plant yet.");
    expect(emptyLines.join(" ")).toContain("There is no account.");
    expect(emptyLines.join("\n")).not.toContain("LOOK CLOSER");
    expect(emptyLines.join("\n")).not.toContain("Turn on location for distance");
    expect(emptyLines).not.toContain("Lantana");
    expect(emptyLines).not.toContain("Ocotillo");
    expect(emptyLines).not.toContain("Red Yucca");

    savedIds.push("lantana", "ocotillo");
    act(() => {
      renderer?.update(createElement(FavoritesScreen));
    });
    expect(rowIds(renderer!)).toEqual(["lantana", "ocotillo"]);
    const lines = textLines(renderer!);
    expect(lines).toContain("Lantana");
    expect(lines).toContain("Ocotillo");
    expect(lines).not.toContain("Red Yucca");
    expect(lines.join("\n")).not.toContain("LOOK CLOSER");
    expect(lines.join("\n")).not.toContain("Turn on location for distance");
    expect(lines.join("\n")).not.toContain("See where");
  });
});
