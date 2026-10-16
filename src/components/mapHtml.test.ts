import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";

describe("map html", () => {
  it("uses OpenFreeMap and names OpenStreetMap, with no API key", () => {
    const html = buildMapHtml([
      {
        id: "ocotillo",
        name: "Ocotillo <script>",
        number: 1,
        latitude: 31.89,
        longitude: -110.94,
        color: "#23402C",
      },
    ]);
    expect(html).toContain("tiles.openfreemap.org");
    expect(html).toContain("maplibre");
    expect(html).not.toContain("tile.openstreetmap.org");
    expect(html).not.toMatch(/api[_-]?key/i);
    expect(html).not.toContain("Ocotillo <script>");
    expect(html).toContain("\\u003cscript>");
    expect(html).toContain("ocotillo");
    expect(html).toContain("importScripts");
    expect(html).toContain("maplibre-gl-csp-worker.js");
    expect(html).toContain("preserveDrawingBuffer");
    expect(html).toContain("button.cluster");
    expect(html).toContain("STREET_ZOOM = 17");
    expect(html).toContain("box-shadow: 0 0 0 5px #A3402A");
    expect(html).toContain("-webkit-line-clamp: 2");
    expect(html).toContain("pos-left");
    expect(html).toContain("maplibregl-ctrl-top-right");
    expect(html).toContain("touchend");
    expect(html).toContain('type: "cluster"');
    expect(html).toContain("setChrome");
    expect(html).toContain("new maplibregl.Marker");
    expect(html).toContain("position: absolute");
    expect(html).toContain("left: 0");
    expect(html).toContain("top: 0");
    expect(html).toContain("will-change: auto");
    expect(html).toContain('type: "log"');
    expect(html).toContain("unhandledrejection");
    expect(html).not.toContain("position: relative; width: 48px");
    expect(html).not.toContain("style.left");
    expect(html).not.toContain('map.on("move", anchorMarkers)');
    expect(html).not.toContain(": number");
  });
});
