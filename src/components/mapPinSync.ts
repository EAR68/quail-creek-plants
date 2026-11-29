import type { MapPinInput } from "@/components/mapHtml";

/**
 * Everything the page draws for a pin except the badges, which setFieldMarks
 * already updates in place. When this key changes the open page gets the new
 * pins through setPins. The WebView is never reloaded for it (VC47-01), and a
 * highlight change such as "Show all plants" repaints at once (VC47-02).
 */
export function pinStructureKey(pins: readonly MapPinInput[]): string {
  return pins
    .map((pin) =>
      [
        pin.id,
        pin.number,
        pin.latitude,
        pin.longitude,
        pin.name,
        pin.chip ?? "",
        pin.color,
        pin.glyph ?? "",
        pin.opacity ?? 1,
        pin.numbered ? 1 : 0,
        pin.tappable === false ? 0 : 1,
        pin.radius ?? "",
        pin.strokeWidth ?? "",
        pin.stroke ?? "",
        pin.accessLabel ?? "",
        pin.chipShift ?? 0,
      ].join(":"),
    )
    .join("|");
}

/** Pins as the page expects them. Badges are plain booleans. */
export function pinsForPage(pins: readonly MapPinInput[]): MapPinInput[] {
  return pins.map((pin) => ({ ...pin, checked: pin.checked === true, waiting: pin.waiting === true }));
}
