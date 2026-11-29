import { describe, expect, it } from "vitest";

import { colocatedPins } from "@/data/colocatedPins";
import type { MapPinInput } from "@/components/mapHtml";

const pins: MapPinInput[] = [
  { id: "a", name: "A", number: 1, latitude: 31.1, longitude: -110.1, color: "#000" },
  { id: "b", name: "B", number: 2, latitude: 32.2, longitude: -111.2, color: "#000" },
  { id: "c", name: "C", number: 3, latitude: 33.3, longitude: -112.3, color: "#000" },
  { id: "d", name: "D", number: 4, latitude: 34.4, longitude: -113.4, color: "#000" },
];

describe("colocated fixture", () => {
  it("puts three plants on the first plant's spot", () => {
    const placed = colocatedPins(pins);
    expect(placed.map((pin) => pin.id)).toEqual(["a", "b", "c"]);
    expect(new Set(placed.map((pin) => `${pin.latitude},${pin.longitude}`)).size).toBe(1);
    expect(placed[0]).toMatchObject({ latitude: 31.1, longitude: -110.1 });
  });
});
