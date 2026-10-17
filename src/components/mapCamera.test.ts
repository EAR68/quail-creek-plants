import { describe, expect, it } from "vitest";

import { rememberMapView, viewAfterPinDismiss, type MapViewSnapshot } from "@/components/mapCamera";

const zoomed: MapViewSnapshot = { longitude: -110.94, latitude: 31.89, zoom: 18, bearing: 0, pitch: 0 };
const wide: MapViewSnapshot = { longitude: -110.95, latitude: 31.88, zoom: 12, bearing: 0, pitch: 0 };

describe("map camera after a pin", () => {
  it("restores the view from before the tap when the card closes or collapses", () => {
    const saved = rememberMapView(null, zoomed);
    expect(rememberMapView(saved, wide)).toEqual(zoomed);
    expect(viewAfterPinDismiss(saved)).toEqual(zoomed);
    expect(viewAfterPinDismiss(null)).toBeNull();
  });
});
