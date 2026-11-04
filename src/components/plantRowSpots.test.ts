import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import { PlantRow } from "@/components/PlantRow";
import type { PlantView } from "@/data/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    const { children, ...rest } = props;
    return createElement(name, rest, children);
  };
}

vi.mock("react-native", () => ({
  Platform: { OS: "ios", select: (options: { ios?: unknown }) => options.ios },
  Pressable: host("Pressable"),
  StyleSheet: { create: (styles: unknown) => styles },
  Text: host("Text"),
  View: host("View"),
  PixelRatio: { getFontScale: () => 1 },
}));

vi.mock("expo-router", () => ({
  Link: (props: { children?: ReactNode }) => props.children ?? null,
  router: { push: () => undefined },
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: () => null,
}));

vi.mock("@/state/AppState", () => ({
  useFavorites: () => ({ isSaved: () => false, toggle: () => undefined }),
}));

function plant(count: number): PlantView {
  return {
    id: "ocotillo",
    commonName: "Ocotillo",
    scientificName: "Fouquieria splendens",
    otherNames: [],
    habits: [],
    native: true,
    nativeLabel: "Native",
    dailyFacts: [],
    funFacts: [],
    edible: false,
    attractsWildlife: false,
    lookCloser: [],
    photos: [],
    locations: Array.from({ length: count }, (_, index) => ({
      latitude: 31.89 + index,
      longitude: -110.94,
      status: "approved" as const,
    })),
    sections: [],
    sources: [],
  };
}

function render(count: number, meters?: number) {
  let renderer: ReactTestRenderer;
  act(() => {
    renderer = create(createElement(PlantRow, { plant: plant(count), meters, onPress: () => undefined }));
  });
  return renderer!;
}

function labels(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAll((node) => typeof node.props?.accessibilityLabel === "string")
    .map((node) => String(node.props.accessibilityLabel));
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root.findAll((node) => String(node.type) === "Text").map((node) =>
    node.children
      .map((child) => (typeof child === "string" ? child : ""))
      .join(""),
  );
}

describe("plant row spot count", () => {
  it("puts the logged spots on the distance line and in the button name", () => {
    const shown = render(4, 0.3 * 1609.344);
    expect(texts(shown).join("\n")).toContain("0.3\u00A0mi\u00A0away · 4\u00A0spots");
    expect(labels(shown)).toContain("Ocotillo, Fouquieria splendens, 0.3 miles away, 4 spots, View");
    const quiet = render(1);
    expect(texts(quiet).join("\n")).toContain("1\u00A0spot");
    expect(labels(quiet)).toContain("Ocotillo, Fouquieria splendens, 1 spot, View");
    const none = render(0);
    expect(texts(none).join("\n")).not.toContain("spot");
    expect(labels(none)).toContain("Ocotillo, Fouquieria splendens, View");
  });
});
