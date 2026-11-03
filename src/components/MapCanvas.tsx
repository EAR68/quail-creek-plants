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
  clearSpotZoom: () => void;
  reload: () => void;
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
  }
>(function MapCanvas({ html, label = "Map of plants", onMessage, onError }, ref) {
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
    clearSpotZoom() {
      webRef.current?.injectJavaScript("window.clearSpotZoom && window.clearSpotZoom(); true;");
    },
    setChrome(chrome: object) {
      const value = JSON.stringify(chrome);
      webRef.current?.injectJavaScript(`window.setChrome && window.setChrome(${value}); true;`);
    },
    reload() {
      webRef.current?.reload?.();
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
