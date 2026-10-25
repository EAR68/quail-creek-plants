import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FactOfTheDay } from "@/components/FactOfTheDay";
import type { DailyFact } from "@/data/dailyFact";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function host(name: string) {
  return function Host(props: { children?: ReactNode }) {
    const { children, ...rest } = props;
    return createElement(name, rest, children);
  };
}

vi.mock("react-native", () => ({
  Pressable: host("Pressable"),
  StyleSheet: { create: (styles: Record<string, unknown>) => styles },
  View: host("View"),
}));

vi.mock("@/components/ui", () => ({
  AppText: host("AppText"),
}));

vi.mock("@/components/plantDetails", () => ({
  openPlantDetails: (id: string, commonName?: string) => push({ id, commonName }),
}));

const jubilee: DailyFact = {
  plantId: "uuid-jubilee",
  commonName: "Orange Jubilee (Orange Bells)",
  text: "The blooms are tubular.",
  fromSummary: false,
};

const lantana: DailyFact = {
  plantId: "lantana",
  commonName: "Lantana",
  text: "One cluster can show several colors.",
  fromSummary: false,
};

function card(fact: DailyFact) {
  return createElement(FactOfTheDay, {
    fact,
    onAnother: () => undefined,
    onOpen: (shown: DailyFact) => push({ id: shown.plantId, commonName: shown.commonName }),
  });
}

function textOf(renderer: ReactTestRenderer): string[] {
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

function seePlant(renderer: ReactTestRenderer) {
  const matches = renderer.root.findAll(
    (node) =>
      String(node.type) === "Pressable" &&
      node.props?.accessibilityLabel === "See this plant, Orange Jubilee (Orange Bells)",
  );
  return matches[0];
}

describe("fact card tap", () => {
  let renderer: ReactTestRenderer | null = null;

  beforeEach(() => {
    push.mockClear();
  });

  it("opens the plant named on the card when the fact rotates between render and tap", () => {
    act(() => {
      renderer = create(card(jubilee));
    });
    expect(textOf(renderer!)).toContain("Orange Jubilee (Orange Bells)");
    const button = seePlant(renderer!);
    act(() => {
      button.props.onPressIn();
    });
    act(() => {
      renderer?.update(card(lantana));
    });
    expect(textOf(renderer!)).toContain("Lantana");
    act(() => {
      button.props.onPress();
    });
    expect(push).toHaveBeenCalledWith({
      id: "uuid-jubilee",
      commonName: "Orange Jubilee (Orange Bells)",
    });
    act(() => {
      renderer?.unmount();
    });
  });

  it("opens the plant the card names after the fact has rotated and the tap starts on the new card", () => {
    act(() => {
      renderer = create(card(jubilee));
    });
    act(() => {
      renderer?.update(card(lantana));
    });
    const button = renderer!.root.findAll(
      (node) => String(node.type) === "Pressable" && node.props?.accessibilityLabel === "See this plant, Lantana",
    )[0];
    act(() => {
      button.props.onPress();
    });
    expect(push).toHaveBeenCalledWith({ id: "lantana", commonName: "Lantana" });
    act(() => {
      renderer?.unmount();
    });
  });

  it("hides See this plant when the fact's plant is not in the catalog", () => {
    act(() => {
      renderer = create(
        createElement(FactOfTheDay, {
          fact: jubilee,
          onAnother: () => undefined,
        }),
      );
    });
    expect(textOf(renderer!)).not.toContain("See this plant");
    expect(
      renderer!.root.findAll(
        (node) =>
          String(node.type) === "Pressable" &&
          String(node.props?.accessibilityLabel ?? "").startsWith("See this plant"),
      ),
    ).toHaveLength(0);
    act(() => {
      renderer?.unmount();
    });
  });
});
