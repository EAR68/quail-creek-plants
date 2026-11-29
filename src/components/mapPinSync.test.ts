import { describe, expect, it } from "vitest";

import type { MapPinInput } from "@/components/mapHtml";
import { pinStructureKey, pinsForPage } from "@/components/mapPinSync";

const base: MapPinInput = {
  id: "ocotillo",
  name: "Ocotillo",
  number: 1,
  latitude: 31.89368,
  longitude: -110.94342,
  color: "#2F5D3A",
  opacity: 1,
  numbered: false,
  chip: "Ocotillo 1",
};

describe("map pin sync (VC47-01, VC47-02)", () => {
  it("changes the key when a queued pin moves, so the page gets the new position", () => {
    const moved = { ...base, latitude: base.latitude + 0.0002 };
    expect(pinStructureKey([moved])).not.toBe(pinStructureKey([base]));
  });

  it("changes the key for highlight fields that the old rebuild key left out", () => {
    const spot = { ...base, numbered: true, radius: 36, stroke: "#1F1A17" };
    const faded = { ...base, opacity: 0.35, tappable: false };
    const recolored = { ...base, color: "#A3402A" };
    const keys = new Set([base, spot, faded, recolored].map((pin) => pinStructureKey([pin])));
    expect(keys.size).toBe(4);
  });

  it("ignores badge-only fields, which already update through setFieldMarks", () => {
    expect(pinStructureKey([{ ...base, checked: true, waiting: true }])).toBe(pinStructureKey([base]));
  });

  it("sends every field the page draws, badges included, as plain booleans", () => {
    const [sent] = pinsForPage([{ ...base, opacity: 0.35, numbered: true, checked: true }]);
    expect(sent).toMatchObject({ id: "ocotillo", opacity: 0.35, numbered: true, checked: true, waiting: false });
  });
});
