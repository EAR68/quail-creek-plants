import { Platform, type ViewStyle } from "react-native";

/** Same ink and sand as the offline card's scrollbar. */
export const PERSISTENT_SCROLL_THUMB = "#23402C";
export const PERSISTENT_SCROLL_TRACK = "#F6F0E4";

/** Thin scrollbar that stays visible while the content is taller than the space. */
export const persistentScrollStyle: ViewStyle | null =
  Platform.OS === "web"
    ? ({ scrollbarWidth: "thin", scrollbarColor: "#23402C #F6F0E4" } as ViewStyle)
    : null;

/** Chrome paints this classic bar. Firefox uses scrollbarColor above. */
export const PERSISTENT_SCROLL_CSS = `
[data-persistent-scroll="true"]::-webkit-scrollbar { width: 10px; }
[data-persistent-scroll="true"]::-webkit-scrollbar-thumb { background: ${PERSISTENT_SCROLL_THUMB}; border-radius: 8px; }
[data-persistent-scroll="true"]::-webkit-scrollbar-track { background: ${PERSISTENT_SCROLL_TRACK}; }
`;

export function installPersistentScroll(): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  if (document.getElementById("persistent-scroll-style")) return;
  const style = document.createElement("style");
  style.id = "persistent-scroll-style";
  style.textContent = PERSISTENT_SCROLL_CSS;
  document.head.appendChild(style);
}

export function markPersistentScroll(node: unknown, on: boolean): void {
  const target =
    node && typeof node === "object" && "getScrollableNode" in node
      ? (node as { getScrollableNode: () => unknown }).getScrollableNode()
      : node;
  if (!target || typeof target !== "object" || !("setAttribute" in target)) return;
  (target as Element).setAttribute("data-persistent-scroll", on ? "true" : "false");
}
