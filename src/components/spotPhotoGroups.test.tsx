import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import { SpotPhotoGroups } from "@/components/SpotPhotoGroups";
import type { OrderedSpot } from "@/data/spotGroups";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    return createElement(name, props, props.children);
  };
}

vi.mock("react-native", () => ({
  Platform: { OS: "android", select: (options: { android?: unknown }) => options.android },
  Pressable: host("Pressable"),
  StyleSheet: { create: (styles: unknown) => styles },
  Text: host("Text"),
  View: host("View"),
}));

vi.mock("expo-router", () => ({
  router: { push: vi.fn() },
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: () => null,
}));

vi.mock("@/components/fontScale", () => ({
  readFontScale: () => 1,
}));

const spot: OrderedSpot = {
  id: "red-yucca-3",
  latitude: 31.893394,
  longitude: -110.956029,
  note: "Quail Creek, Sahuarita AZ; average of 2 photos taken 2026-11-02 (new individual)",
  place: "Spot 3",
  number: 3,
  meters: 1200,
  curatorIndex: 2,
};

function textOf(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAll((node) => typeof node.children?.[0] === "string")
    .map((node) => String(node.children?.[0]))
    .join("\n");
}

describe("spot photo group titles", () => {
  it("does not repeat the number when a spot has no road name", () => {
    let renderer: ReactTestRenderer | null = null;
    act(() => {
      renderer = create(
        createElement(SpotPhotoGroups, {
          mode: "list",
          photos: [],
          spots: [spot],
          openedNumber: null,
          permissionGranted: false,
        }),
      );
    });
    const text = textOf(renderer!);
    expect(text).toContain("Spot 3 (0 photos)");
    expect(text).not.toContain("Spot 3 · Spot 3");
    act(() => {
      renderer?.unmount();
    });
  });
});
