import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";

type Frame = {
  contentWindow?: {
    setUserLocation?: (latitude: number, longitude: number) => void;
    setSelected?: (id: string | null) => void;
  } | null;
};

export type MapCanvasHandle = {
  setUserLocation: (latitude: number, longitude: number) => void;
  setSelected: (id: string | null) => void;
};

export const MapCanvas = forwardRef<
  MapCanvasHandle,
  {
    html: string;
    onMessage: (data: string) => void;
    onError: () => void;
  }
>(function MapCanvas({ html, onMessage }, ref) {
  const frameRef = useRef<Frame | null>(null);

  useImperativeHandle(ref, () => ({
    setUserLocation(latitude: number, longitude: number) {
      frameRef.current?.contentWindow?.setUserLocation?.(latitude, longitude);
    },
    setSelected(id: string | null) {
      frameRef.current?.contentWindow?.setSelected?.(id);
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
      title: "Map of plants around Quail Creek",
      srcDoc: html,
      style: { border: 0, width: "100%", height: "100%", backgroundColor: "#E7D3B0" },
      ref: (node: Frame | null) => {
        frameRef.current = node;
      },
    } as never,
  );
});
