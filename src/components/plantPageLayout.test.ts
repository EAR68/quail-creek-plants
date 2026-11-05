import { createElement } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlantPagePhotos } from "@/components/PlantPagePhotos";
import { PlantStickyHeader } from "@/components/PlantStickyHeader";
import { scaledNameSize, spotPinDiameter } from "@/data/plantPage";
import type { OrderedSpot, SpotPhoto } from "@/data/spotGroups";
import { theme } from "@/theme/theme";

const font = vi.hoisted(() => ({ scale: 1 }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: unknown }) {
    const { children, ...rest } = props;
    return createElement(name, rest, children as never);
  };
}

vi.mock("react-native", () => ({
  Platform: { OS: "web", select: (options: { web?: unknown; default?: unknown }) => options.web ?? options.default },
  Pressable: host("Pressable"),
  StyleSheet: { create: (styles: unknown) => styles },
  Text: host("Text"),
  View: host("View"),
  PixelRatio: { get: () => 1, getFontScale: () => font.scale },
}));

vi.mock("expo-router", () => ({
  router: { back: vi.fn() },
}));

vi.mock("@/components/PlantImage", () => ({
  PlantImage: (props: { file: string; label?: string }) => createElement("PlantImage", props),
}));

function flatten(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map((part) => flatten(part)));
  if (style && typeof style === "object") return style as Record<string, unknown>;
  return {};
}

function spot(id: string, number: number, place: string): OrderedSpot {
  return { id, number, place, latitude: 31.89, longitude: -110.94, meters: 0, curatorIndex: number };
}

const spots = [
  spot("a", 1, "East Quail Crossing Boulevard"),
  spot("b", 2, "East Longspur Plaza"),
  spot("c", 3, "East Quail Crossing Boulevard"),
  spot("d", 4, ""),
];

const photos: SpotPhoto[] = [
  { file: "hero.jpg", caption: "Habit", sortOrder: 1, locationId: "c" },
  { file: "a1.jpg", caption: "Leaves", sortOrder: 2, locationId: "a" },
  { file: "b1.jpg", caption: "Second", sortOrder: 3, locationId: "b" },
];

describe("plant page layout at a large font", () => {
  let renderer: ReactTestRenderer | null = null;

  beforeEach(() => {
    font.scale = 1;
    (globalThis as { window?: { __QA_FS?: number } }).window = { __QA_FS: 1 };
  });

  afterEach(() => {
    act(() => {
      renderer?.unmount();
    });
    renderer = null;
  });

  function renderPhotos(scale: number) {
    font.scale = scale;
    (globalThis as { window?: { __QA_FS?: number } }).window = { __QA_FS: scale };
    act(() => {
      renderer?.unmount();
      renderer = create(createElement(PlantPagePhotos, { photos, spots }));
    });
    return renderer!;
  }

  it("keeps the numbered pin at least 32dp and grows it with the font scale", () => {
    const small = renderPhotos(0.5);
    const pinAtHalf = small.root.findAll((node) => flatten(node.props?.style).backgroundColor === theme.colors.terracotta)[0];
    const halfBox = flatten(pinAtHalf?.props.style);
    const halfNumber = flatten(pinAtHalf?.findAll((node) => String(node.type) === "Text")[0]?.props.style).fontSize;
    expect(halfBox.width).toBe(spotPinDiameter(0.5));
    expect(halfBox.width).toBe(32);
    expect(halfBox.borderColor).toBe(theme.colors.white);
    expect(halfBox.borderWidth).toBe(3);
    expect(flatten(pinAtHalf?.parent?.props.style).alignItems).toBe("flex-start");
    expect(flatten(pinAtHalf?.parent?.props.style).minHeight).toBeUndefined();

    const large = renderPhotos(2);
    const pin = large.root.findAll((node) => flatten(node.props?.style).backgroundColor === theme.colors.terracotta)[0];
    const box = flatten(pin?.props.style);
    expect(box.width).toBe(64);
    expect(box.height).toBe(64);
    const number = pin?.findAll((node) => String(node.type) === "Text")[0];
    expect(flatten(number?.props.style).fontSize).toBeGreaterThan(halfNumber as number);
  });

  it("renders every counted spot, including one whose only photo is the hero", () => {
    const page = renderPhotos(1);
    const count = page.root.findAll((node) => String(node.props?.accessibilityLabel ?? "").includes("spots"))[0];
    const headings = page.root.findAll(
      (node) => String(node.type) === "Text" && String(node.props?.children).startsWith("Spot "),
    );
    expect(String(count?.props.accessibilityLabel).startsWith(`${headings.length} spots`)).toBe(true);
    expect(headings.map((node) => node.props.children)).toEqual([
      "Spot 1 · East Quail Crossing Boulevard",
      "Spot 2 · East Longspur Plaza",
      "Spot 3 · East Quail Crossing Boulevard",
      "Spot 4",
    ]);
    const seePhoto = page.root.findAll((node) => node.props?.accessibilityLabel === "See photo")[0] as ReactTestInstance;
    const image = seePhoto.findAll((node) => String(node.type) === "PlantImage")[0];
    expect(image?.props.file).toBe("hero.jpg");
  });

  it("scales both sticky names with the system font and still scales when compact", () => {
    font.scale = 2;
    (globalThis as { window?: { __QA_FS?: number } }).window = { __QA_FS: 2 };
    act(() => {
      renderer = create(
        createElement(PlantStickyHeader, {
          commonName: "Ocotillo",
          scientificName: "Fouquieria splendens",
          scrolled: true,
        }),
      );
    });
    const names = renderer!.root.findAll(
      (node) => String(node.type) === "Text" && (node.props.children === "Ocotillo" || node.props.children === "Fouquieria splendens"),
    );
    expect(names).toHaveLength(2);
    for (const name of names) {
      expect(name.props.allowFontScaling).not.toBe(false);
      expect(name.props.maxFontSizeMultiplier == null || name.props.maxFontSizeMultiplier >= 2).toBe(true);
      expect(name.props.numberOfLines).toBeUndefined();
      expect(name.props.textBreakStrategy).toBe("simple");
      expect(flatten(name.props.style).hyphens).toBe("none");
    }
    const common = names.find((node) => node.props.children === "Ocotillo");
    const scientific = names.find((node) => node.props.children === "Fouquieria splendens");
    expect(flatten(common?.props.style).fontSize).toBeCloseTo(scaledNameSize(theme.fontSize.title3, 0.92, 2));
    expect(flatten(scientific?.props.style).fontSize).toBeCloseTo(scaledNameSize(theme.fontSize.caption, 0.92, 2));
    const back = renderer!.root.findAll((node) => node.props?.accessibilityLabel === "Back")[0];
    expect(flatten(back?.props.style).backgroundColor).toBe("#EADBC2");
  });

  it("grows the more tile at font scale 2 and keeps the pin out of accessibility", () => {
    font.scale = 2;
    (globalThis as { window?: { __QA_FS?: number } }).window = { __QA_FS: 2 };
    const opened: string[] = [];
    act(() => {
      renderer = create(
        createElement(PlantPagePhotos, {
          spots,
          photos: [
            ...photos,
            { file: "a2.jpg", caption: "Second leaf", sortOrder: 4, locationId: "a" },
            { file: "a3.jpg", caption: "Third leaf", sortOrder: 5, locationId: "a" },
          ],
          onOpenPhoto: (file: string) => opened.push(file),
        }),
      );
    });
    const more = renderer!.root.findAll(
      (node) => String(node.type) === "Pressable" && node.props?.accessibilityLabel === "+ 1 more",
    )[0];
    const box = flatten(more?.props.style);
    expect(box.height).toBeUndefined();
    expect(box.width).toBeUndefined();
    expect(box.minHeight).toBeGreaterThan(96);
    expect(box.minWidth).toBeGreaterThan(96);
    expect(box.minHeight).toBeGreaterThanOrEqual(48);
    expect(more?.props.accessibilityRole).toBe("button");
    act(() => {
      more?.props.onPress();
    });
    expect(opened).toEqual(["a3.jpg"]);
    const pin = renderer!.root.findAll((node) => flatten(node.props?.style).backgroundColor === theme.colors.terracotta)[0];
    expect(pin?.props.accessibilityElementsHidden).toBe(true);
    expect(pin?.props.importantForAccessibility).toBe("no-hide-descendants");
    expect(pin?.props.accessibilityLabel).toBeUndefined();
    const heading = renderer!.root.findAll(
      (node) => String(node.type) === "Text" && node.props?.children === "Spot 1 · East Quail Crossing Boulevard",
    );
    expect(heading).toHaveLength(1);
  });
});
