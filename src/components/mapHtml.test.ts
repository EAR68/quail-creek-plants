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
    expect(html).toContain("STREET_ZOOM = 17");
    expect(html).toContain('cluster: true');
    expect(html).toContain("addImage");
    expect(html).toContain('"leaf"');
    expect(html).toContain('"cactus"');
    expect(html).toContain('"text-max-width": 9');
    expect(html).toContain('"text-allow-overlap": overlap');
    expect(html).toContain("text-variable-anchor");
    expect(html).toContain("clusterMaxZoom: MAX_ZOOM");
    expect(html).toContain("styleimagemissing");
    expect(html).toContain("encodeURIComponent");
    expect(html).toContain("image.onload");
    expect(html).toContain("#5CDB3A");
    expect(html).toContain("#B6F25A");
    expect(html).toContain("#FF5A1F");
    expect(html).toContain("Map of 1 plant.");
    expect(html).not.toContain("ellipse");
    expect(html).toContain("queryRenderedFeatures");
    expect(html).toContain('map.on("click", layer');
    expect(html).toContain("setPadding");
    expect(html).toContain("numericFilter");
    expect(html).toContain('"coalesce"');
    expect(html).not.toContain("...");
    expect(html).toContain('circle-radius": 30');
    expect(html).toContain("#A3402A");
    expect(html).toContain("maplibregl-ctrl-top-right");
    expect(html).toContain("touchend");
    expect(html).toContain('type: "cluster"');
    expect(html).toContain("getClusterLeaves(clusterId, 100, 0)");
    expect(html).toContain("getClusterExpansionZoom(clusterId)");
    expect(html).toContain("Promise.all");
    expect(html).toContain("expansionZoom > ceiling");
    expect(html).toContain("Math.max(expansionZoom, current + 1)");
    expect(html).toContain("sameCoordinates(leaves)");
    expect(html).not.toContain("current + 0.05");
    expect(html).not.toContain("function (err, leaves)");
    expect(html).toContain("canvas.width = 1");
    expect(html).toContain("setChrome");
    expect(html).toContain('type: "log"');
    expect(html).toContain('type: "map-loaded"');
    expect(html).toContain('type: "milestone"');
    expect(html).toContain("boot-style-url");
    expect(html).toContain('fail("webgl", true)');
    expect(html).toContain("console.warn");
    expect(html).toContain("icons-fallback");
    expect(html).toContain("unhandledrejection");
    expect(html).not.toContain("new maplibregl.Marker");
    expect(html).not.toContain("-webkit-line-clamp");
    expect(html).not.toContain("style.left");
    expect(html).not.toContain('map.on("move", anchorMarkers)');
    expect(html).not.toContain(": number");
  });
});
