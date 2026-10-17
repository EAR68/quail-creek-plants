import { describe, expect, it } from "vitest";

import { mapWebViewLayerType, markerScreenPoint } from "@/components/markerAnchor";

describe("marker screen point", () => {
  it("moves with the camera by the same pixel delta and keeps the spread offset", () => {
    const offsetX = 18;
    const offsetY = -7;
    const before = markerScreenPoint(210, 340, offsetX, offsetY);
    expect(before).toEqual({ x: 228, y: 333 });

    const panX = -64;
    const panY = 40;
    const after = markerScreenPoint(210 + panX, 340 + panY, offsetX, offsetY);
    expect(after.x - before.x).toBe(panX);
    expect(after.y - before.y).toBe(panY);
    expect(after).toEqual({ x: 228 + panX, y: 333 + panY });
  });

  it("uses a hardware layer now that pins are drawn in the WebGL canvas", () => {
    expect(mapWebViewLayerType).toBe("hardware");
  });
});
