import type { MapPinInput } from "@/components/mapHtml";
import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";

type Frame = {
  contentWindow?: {
    setUserLocation?: (latitude: number, longitude: number) => void;
    setSelected?: (id: string | null, center?: boolean, spot?: number | null) => void;
    setChrome?: (chrome: object) => void;
    focusSpots?: (plantId: string, topPad: number, bottomPad?: number) => void;
    focusOneSpot?: (longitude: number, latitude: number, reduceMotion: boolean) => void;
    clearSpotZoom?: () => void;
    restoreView?: (longitude: number, latitude: number, zoom: number) => void;
    retryTiles?: (stuck?: boolean) => void;
    mapHeartbeat?: () => void;
    setFieldCheck?: (on: boolean, reduceMotion?: boolean) => void;
    setFieldMarks?: (marks: { id: string; number: number; checked?: boolean; waiting?: boolean }[]) => void;
    setPins?: (pins: MapPinInput[]) => void;
  } | null;
};

export type MapCanvasHandle = {
  setUserLocation: (latitude: number, longitude: number) => void;
  setSelected: (id: string | null, center?: boolean, spot?: number | null) => void;
  setChrome: (chrome: object) => void;
  focusSpots: (plantId: string, topPad: number, bottomPad?: number) => void;
  focusOneSpot: (longitude: number, latitude: number, reduceMotion: boolean) => void;
  clearSpotZoom: () => void;
  restoreView: (longitude: number, latitude: number, zoom: number) => void;
  /** stuck: also drop tiles whose requests hang, so they are asked for again now (VC52-02). */
  retryTiles: (stuck?: boolean) => void;
  ping: () => void;
  reload: () => void;
  setFieldCheck: (on: boolean, reduceMotion?: boolean) => void;
  setFieldMarks: (marks: { id: string; number: number; checked?: boolean; waiting?: boolean }[]) => void;
  /** Replaces the pins in the open page. Never reloads the WebView. */
  setPins: (pins: MapPinInput[]) => void;
};

export const MapCanvas = forwardRef<
  MapCanvasHandle,
  {
    html: string;
    label?: string;
    onMessage: (data: string) => void;
    onError: (detail: { code?: number; description?: string; url?: string }) => void;
  }
>(function MapCanvas({ html, label = "Map of plants", onMessage }, ref) {
  const frameRef = useRef<Frame | null>(null);
  // srcdoc documents have origin "null", while a blob worker keeps the page origin.
  // MapLibre ignores tile messages when those origins differ, so the map never requests tiles.
  const url = useMemo(
    () => URL.createObjectURL(new Blob([html], { type: "text/html" })),
    [html],
  );
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useImperativeHandle(ref, () => ({
    setUserLocation(latitude: number, longitude: number) {
      frameRef.current?.contentWindow?.setUserLocation?.(latitude, longitude);
    },
    setSelected(id: string | null, center = false, spot?: number | null) {
      frameRef.current?.contentWindow?.setSelected?.(id, center, spot);
    },
    focusSpots(plantId: string, topPad: number, bottomPad = 0) {
      frameRef.current?.contentWindow?.focusSpots?.(plantId, topPad, bottomPad);
    },
    focusOneSpot(longitude: number, latitude: number, reduceMotion: boolean) {
      frameRef.current?.contentWindow?.focusOneSpot?.(longitude, latitude, reduceMotion);
    },
    clearSpotZoom() {
      frameRef.current?.contentWindow?.clearSpotZoom?.();
    },
    restoreView(longitude: number, latitude: number, zoom: number) {
      frameRef.current?.contentWindow?.restoreView?.(longitude, latitude, zoom);
    },
    retryTiles(stuck?: boolean) {
      frameRef.current?.contentWindow?.retryTiles?.(stuck === true);
    },
    ping() {
      frameRef.current?.contentWindow?.mapHeartbeat?.();
    },
    setChrome(chrome: object) {
      frameRef.current?.contentWindow?.setChrome?.(chrome);
    },
    reload() {
      const frame = frameRef.current?.contentWindow as { location?: { reload?: () => void } } | null | undefined;
      frame?.location?.reload?.();
    },
    setFieldCheck(on: boolean, reduceMotion = false) {
      frameRef.current?.contentWindow?.setFieldCheck?.(on, reduceMotion);
    },
    setPins(pins) {
      frameRef.current?.contentWindow?.setPins?.(pins);
    },
    setFieldMarks(marks) {
      frameRef.current?.contentWindow?.setFieldMarks?.(marks);
    },
  }));

  useEffect(() => {
    const listener = (event: { data?: unknown }) => {
      if (typeof event.data === "string") onMessage(event.data);
    };
    const target = globalThis as unknown as {
      addEventListener: (type: string, listener: (event: { data?: unknown }) => void) => void;
      removeEventListener: (type: string, listener: (event: { data?: unknown }) => void) => void;
    };
    target.addEventListener("message", listener);
    return () => target.removeEventListener("message", listener);
  }, [onMessage]);

  return createElement(
    "iframe" as never,
    {
      title: label,
      src: url,
      style: { border: 0, width: "100%", height: "100%", backgroundColor: "#E7D3B0" },
      ref: (node: Frame | null) => {
        frameRef.current = node;
      },
    } as never,
  );
});
