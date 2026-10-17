import type { MapPinInput } from "@/components/mapHtml";

/** Dev-only query and switch. Three plants share one spot so a max-zoom cluster can open the list. */
export const COLOCATED_FIXTURE = "colocated";

export function colocatedPins(pins: readonly MapPinInput[]): MapPinInput[] {
  const picked = pins.slice(0, 3);
  const first = picked[0];
  if (!first) return [];
  return picked.map((pin) => ({
    ...pin,
    latitude: first.latitude,
    longitude: first.longitude,
  }));
}
