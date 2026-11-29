import { createElement, forwardRef, useImperativeHandle, type ReactNode, type Ref } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PlantMap } from "@/components/PlantMap";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type NetState = { isConnected?: boolean; isInternetReachable?: boolean };

const network = vi.hoisted(() => {
  const listeners = new Set<(state: NetState) => void>();
  return {
    listeners,
    state: { isConnected: true, isInternetReachable: true } as NetState,
  };
});

vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  PixelRatio: { get: () => 1, getFontScale: () => 1 },
  Platform: { OS: "ios", select: (options: { ios?: unknown; default?: unknown }) => options.ios ?? options.default },
  Pressable: ({ children, ...props }: { children?: ReactNode }) => createElement("Pressable", props, children),
  ScrollView: ({ children, ...props }: { children?: ReactNode }) => createElement("ScrollView", props, children),
  StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
  Text: ({ children, ...props }: { children?: ReactNode }) => createElement("Text", props, children),
  View: ({ children, ...props }: { children?: ReactNode }) => createElement("View", props, children),
  AppState: {
    addEventListener: () => ({ remove() {} }),
    currentState: "active",
  },
}));

vi.mock("expo-network", () => ({
  getNetworkStateAsync: vi.fn(async () => network.state),
  addNetworkStateListener: (listener: (state: NetState) => void) => {
    network.listeners.add(listener);
    return { remove: () => network.listeners.delete(listener) };
  },
}));

vi.mock("expo-router", () => ({
  router: { push: vi.fn(), back: vi.fn(), replace: vi.fn() },
}));

vi.mock("@/components/mapHtml", () => ({
  buildMapHtml: () => "<html></html>",
}));

vi.mock("react-native-webview", () => ({
  default: forwardRef(function WebView(
    props: Record<string, unknown>,
    ref: Ref<{ injectJavaScript: () => void; reload: () => void }>,
  ) {
    useImperativeHandle(ref, () => ({
      injectJavaScript() {},
      reload() {},
    }));
    return createElement("WebView", props);
  }),
}));

const pin = {
  id: "ocotillo",
  name: "Ocotillo",
  number: 1,
  latitude: 31.89,
  longitude: -110.94,
  color: "#2F5D3A",
};

function bridge(message: Record<string, unknown>) {
  return { nativeEvent: { data: JSON.stringify(message) } };
}

describe("release WebView logs", () => {
  afterEach(() => {
    delete (globalThis as { __DEV__?: boolean }).__DEV__;
    network.listeners.clear();
  });

  it("warns for every WebView failure path when __DEV__ is false", async () => {
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let renderer: ReactTestRenderer | null = null;
    try {
      await act(async () => {
        renderer = create(createElement(PlantMap, { pins: [pin] }));
      });
      const web = renderer!.root.findAll((node) => String(node.type) === "WebView")[0];
      if (!web) throw new Error("WebView was not rendered.");
      await act(async () => {
        web.props.onMessage(bridge({ type: "error", reason: "webgl", fatal: true }));
        web.props.onMessage(bridge({ type: "error", reason: "library", fatal: true }));
        web.props.onMessage(bridge({ type: "error", reason: "offline", fatal: true }));
        web.props.onMessage(
          bridge({ type: "error", reason: "webview", fatal: true, code: -2, description: "net::ERR_NAME_NOT_RESOLVED" }),
        );
        web.props.onMessage(bridge({ type: "error", reason: "Failed to load style", fatal: true }));
        web.props.onMessage(bridge({ type: "error", reason: "tile", fatal: false }));
        web.props.onMessage(bridge({ type: "milestone", name: "sources-added" }));
        web.props.onMessage(bridge({ type: "log", message: "padding-applied top=1" }));
        web.props.onMessage(bridge({ type: "map-loaded", message: "map-loaded via load" }));
        web.props.onError({ nativeEvent: { code: -2, description: "net::ERR_FAILED", url: "https://localhost/" } });
        web.props.onHttpError({
          nativeEvent: { statusCode: 502, description: "Bad Gateway", url: "https://tiles.example/style" },
        });
      });

      const lines = warn.mock.calls.map((call) => call.map((part) => String(part)).join(" "));
      for (const reason of ["webgl", "library", "offline", "webview", "Failed to load style", "tile"]) {
        expect(lines.some((line) => line.includes("[map]") && line.includes(reason))).toBe(true);
      }
      expect(lines.some((line) => line.includes("QC.Map webview error code=-2"))).toBe(true);
      expect(lines.some((line) => line.includes("QC.Map webview http code=502"))).toBe(true);
      expect(lines.some((line) => line.includes("sources-added"))).toBe(false);
      expect(lines.some((line) => line.includes("padding-applied"))).toBe(false);
      expect(lines.some((line) => line.includes("map-loaded via load"))).toBe(false);
    } finally {
      warn.mockRestore();
      await act(async () => {
        renderer?.unmount();
      });
    }
  });
});
