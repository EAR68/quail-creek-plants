import type { MapPinInput } from "@/components/mapHtml";
import { createElement, forwardRef, useImperativeHandle, useRef, type ComponentType } from "react";
import { StyleSheet } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { mapWebViewLayerType } from "@/components/markerAnchor";
import { webViewErrorLine } from "@/components/mapStatus";

export type MapCanvasHandle = {
  setUserLocation: (latitude: number, longitude: number) => void;
  setSelected: (id: string | null, center?: boolean, spot?: number | null) => void;
  setChrome: (chrome: object) => void;
  focusSpots: (plantId: string, topPad: number, bottomPad?: number) => void;
  focusOneSpot: (longitude: number, latitude: number, reduceMotion: boolean) => void;
  clearSpotZoom: () => void;
  restoreView: (longitude: number, latitude: number, zoom: number) => void;
  centerSpot: (longitude: number, latitude: number, reduceMotion: boolean) => void;
  /** stuck: also drop tiles whose requests hang, so they are asked for again now (VC52-02). */
  retryTiles: (stuck?: boolean) => void;
  ping: () => void;
  reload: () => void;
  setFieldCheck: (on: boolean, reduceMotion?: boolean) => void;
  setFieldMarks: (marks: { id: string; number: number; checked?: boolean; waiting?: boolean }[]) => void;
  /** Replaces the pins in the open page. Never reloads the WebView. */
  setPins: (pins: MapPinInput[]) => void;
};

type MapWebView = {
  injectJavaScript: (script: string) => void;
  reload?: () => void;
};

export const MapCanvas = forwardRef<
  MapCanvasHandle,
  {
    html: string;
    label?: string;
    onMessage: (data: string) => void;
    onError: (detail: { code?: number; description?: string; url?: string }) => void;
    onProcessGone?: (platform: "android" | "ios") => void;
  }
>(function MapCanvas({ html, label = "Map of plants", onMessage, onError, onProcessGone }, ref) {
  const webRef = useRef<MapWebView>(null);

  useImperativeHandle(ref, () => ({
    setUserLocation(latitude: number, longitude: number) {
      webRef.current?.injectJavaScript(
        `window.setUserLocation && window.setUserLocation(${latitude}, ${longitude}); true;`,
      );
    },
    setSelected(id: string | null, center = false, spot?: number | null) {
      const value = JSON.stringify(id);
      const spotValue = spot == null ? "null" : String(spot);
      webRef.current?.injectJavaScript(
        `window.setSelected && window.setSelected(${value}, ${center ? "true" : "false"}, ${spotValue}); true;`,
      );
    },
    focusSpots(plantId: string, topPad: number, bottomPad = 0) {
      const id = JSON.stringify(plantId);
      const top = Number.isFinite(topPad) ? Math.round(topPad) : 0;
      const bottom = Number.isFinite(bottomPad) ? Math.round(bottomPad) : 0;
      webRef.current?.injectJavaScript(`window.focusSpots && window.focusSpots(${id}, ${top}, ${bottom}); true;`);
    },
    focusOneSpot(longitude: number, latitude: number, reduceMotion: boolean) {
      const lon = Number(longitude);
      const lat = Number(latitude);
      const calm = reduceMotion ? "true" : "false";
      webRef.current?.injectJavaScript(`window.focusOneSpot && window.focusOneSpot(${lon}, ${lat}, ${calm}); true;`);
    },
    clearSpotZoom() {
      webRef.current?.injectJavaScript("window.clearSpotZoom && window.clearSpotZoom(); true;");
    },
    restoreView(longitude: number, latitude: number, zoom: number) {
      webRef.current?.injectJavaScript(
        `window.restoreView && window.restoreView(${Number(longitude)}, ${Number(latitude)}, ${Number(zoom)}); true;`,
      );
    },
    centerSpot(longitude: number, latitude: number, reduceMotion: boolean) {
      webRef.current?.injectJavaScript(
        `window.centerSpot && window.centerSpot(${Number(longitude)}, ${Number(latitude)}, ${reduceMotion ? "true" : "false"}); true;`,
      );
    },
    retryTiles(stuck?: boolean) {
      webRef.current?.injectJavaScript(`window.retryTiles && window.retryTiles(${stuck ? "true" : "false"}); true;`);
    },
    ping() {
      webRef.current?.injectJavaScript("window.mapHeartbeat && window.mapHeartbeat(); true;");
    },
    setChrome(chrome: object) {
      const value = JSON.stringify(chrome);
      webRef.current?.injectJavaScript(`window.setChrome && window.setChrome(${value}); true;`);
    },
    reload() {
      webRef.current?.reload?.();
    },
    setFieldCheck(on: boolean, reduceMotion = false) {
      webRef.current?.injectJavaScript(
        `window.setFieldCheck && window.setFieldCheck(${on ? "true" : "false"}, ${reduceMotion ? "true" : "false"}); true;`,
      );
    },
    setPins(pins) {
      const value = JSON.stringify(pins).replace(/</g, "\\u003c");
      webRef.current?.injectJavaScript(`window.setPins && window.setPins(${value}); true;`);
    },
    setFieldMarks(marks) {
      const value = JSON.stringify(marks);
      webRef.current?.injectJavaScript(`window.setFieldMarks && window.setFieldMarks(${value}); true;`);
    },
  }));

  // WebView's default generic intersects its props with `undefined`, so the JSX props are cast.
  const webViewProps = {
    ref: webRef,
    style: styles.web,
    source: { html, baseUrl: "https://localhost" },
    // Pins are part of the WebGL canvas, so a hardware layer pans the tiles and
    // the pins together. DOM left/top updates are not used: they scroll the
    // map container during a touch and the drag is cancelled.
    androidLayerType: mapWebViewLayerType,
    overScrollMode: "never",
    webviewDebuggingEnabled: __DEV__,
    originWhitelist: ["*"],
    onMessage: (event: WebViewMessageEvent) => onMessage(event.nativeEvent.data),
    onError: (event: { nativeEvent?: { code?: number; description?: string; url?: string } }) => {
      const native = event.nativeEvent;
      const detail = { code: native?.code, description: native?.description, url: native?.url };
      console.warn(webViewErrorLine("error", detail));
      onError(detail);
    },
    onHttpError: (event: { nativeEvent?: { statusCode?: number; description?: string; url?: string } }) => {
      const native = event.nativeEvent;
      const detail = { code: native?.statusCode, description: native?.description, url: native?.url };
      console.warn(webViewErrorLine("http", detail));
      onError(detail);
    },
    onRenderProcessGone: () => onProcessGone?.("android"),
    onContentProcessDidTerminate: () => onProcessGone?.("ios"),
    // CSS pixels stay CSS pixels. The zoom glyphs size themselves from fontScale.
    textZoom: 100,
    javaScriptEnabled: true,
    domStorageEnabled: true,
    setSupportMultipleWindows: false,
    accessibilityLabel: label,
  };

  return createElement(
    WebView as unknown as ComponentType<Record<string, unknown>>,
    webViewProps as unknown as Record<string, unknown>,
  );
});

const styles = StyleSheet.create({
  web: {
    flex: 1,
    backgroundColor: "transparent",
  },
});
