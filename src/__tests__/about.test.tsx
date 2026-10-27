import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

import AboutScreen from "@/app/about";

const FEEDBACK = "quailcreekwonder@gmail.com";

const { openLink } = vi.hoisted(() => ({
  openLink: vi.fn(),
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

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("expo-router", () => ({
  router: { back: vi.fn(), push: vi.fn() },
}));

vi.mock("@/components/FormattedText", () => ({
  openLink: (...args: unknown[]) => openLink(...args),
}));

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

function filesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found;
}

describe("about feedback", () => {
  it("uses the Quail Creek Wonder mailbox and no example address", () => {
    let renderer: ReactTestRenderer | null = null;
    act(() => {
      renderer = create(createElement(AboutScreen));
    });
    const page = renderer!;
    expect(visibleText(page)).toContain(FEEDBACK);
    const button = page.root.findAll(
      (node) => String(node.type) === "Pressable" && node.props?.accessibilityLabel === "Send feedback",
    );
    expect(button).toHaveLength(1);
    act(() => {
      button[0].props.onPress();
    });
    expect(openLink).toHaveBeenCalledWith(`mailto:${FEEDBACK}`);

    const exampleDomain = "quailcreek." + "example";
    const hits = filesUnder("src").filter((path) => readFileSync(path, "utf8").includes(exampleDomain));
    expect(hits).toEqual([]);
    act(() => {
      page.unmount();
    });
  });
});
