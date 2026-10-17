import { createElement, forwardRef, useImperativeHandle, useRef, type ComponentType } from "react";
import { StyleSheet } from "react-native";
import WebView, { type WebViewMessageEvent } from "react-native-webview";

import { mapWebViewLayerType } from "@/components/markerAnchor";

export type MapCanvasHandle = {
  setUserLocation: (latitude: number, longitude: number) => void;
  setSelected: (id: string | null, center?: boolean) => void;
  setChrome: (chrome: Record<string, number>) => void;
};

type MapWebView = {
  injectJavaScript: (script: string) => void;
};

export const MapCanvas = forwardRef<
  MapCanvasHandle,
  {
    html: string;
    onMessage: (data: string) => void;
    onError: () => void;
  }
>(function MapCanvas({ html, onMessage, onError }, ref) {
  const webRef = useRef<MapWebView>(null);

  useImperativeHandle(ref, () => ({
    setUserLocation(latitude: number, longitude: number) {
      webRef.current?.injectJavaScript(
        `window.setUserLocation && window.setUserLocation(${latitude}, ${longitude}); true;`,
      );
    },
    setSelected(id: string | null, center = false) {
      const value = JSON.stringify(id);
      webRef.current?.injectJavaScript(
        `window.setSelected && window.setSelected(${value}, ${center ? "true" : "false"}); true;`,
      );
    },
    setChrome(chrome: Record<string, number>) {
      const value = JSON.stringify(chrome);
      webRef.current?.injectJavaScript(`window.setChrome && window.setChrome(${value}); true;`);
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
    onError,
    onHttpError: onError,
    javaScriptEnabled: true,
    domStorageEnabled: true,
    setSupportMultipleWindows: false,
    accessibilityLabel:
      "Street map with numbered plant markers. Use the plus and minus buttons to zoom.",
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
