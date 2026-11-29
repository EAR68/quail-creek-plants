import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";

function withoutMapLibre(html: string): string {
  return html
    .replace(/<style\b[^>]*data-maplibre="5\.6\.1"[^>]*>[\s\S]*?<\/style>/, "")
    .replace(/<script\b[^>]*data-maplibre="5\.6\.1"[^>]*>[\s\S]*?<\/script>/, "");
}

describe("map html", () => {
  it("does not load MapLibre from unpkg or any other CDN", () => {
    const html = buildMapHtml([
      {
        id: "ocotillo",
        name: "Ocotillo",
        number: 1,
        latitude: 31.89,
        longitude: -110.94,
        color: "#2F5D3A",
      },
    ]);
    const page = withoutMapLibre(html);
    expect(page).not.toMatch(/<script\b[^>]*\bsrc\s*=\s*["']https?:/i);
    expect(page).not.toMatch(/<link\b[^>]*\bhref\s*=\s*["']https?:/i);
    expect(page).not.toMatch(/importScripts\(\s*['"]https?:/i);
    expect(page).not.toMatch(/unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com/i);
    expect(html).toContain('data-maplibre="5.6.1"');
  });

  it("uses OpenFreeMap and names OpenStreetMap, with no API key", () => {
    const html = withoutMapLibre(buildMapHtml([
      {
        id: "ocotillo",
        name: "Ocotillo <script>",
        number: 1,
        latitude: 31.89,
        longitude: -110.94,
        color: "#2F5D3A",
      },
    ]));
    expect(html).toContain("tiles.openfreemap.org");
    expect(html).toContain("maplibre");
    expect(html).not.toContain("tile.openstreetmap.org");
    expect(html).not.toMatch(/api[_-]?key/i);
    expect(html).not.toContain("Ocotillo <script>");
    expect(html).toContain("\\u003cscript>");
    expect(html).toContain("ocotillo");
    expect(html).toContain('fail("offline", true)');
    expect(html).toContain("Failed to fetch");
    expect(html).toContain("tiles-incomplete");
    expect(html).toContain("tiles-ready");
    expect(html).toContain("function isTileOrGlyphError");
    expect(html).toContain("function chromeKeepsCamera");
    expect(html).toContain("textSize * 0.48");
    expect(html).not.toContain("textSize * 0.62");
    expect(html).toContain("function labelAnchors");
    const pageScripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((match) => match[1]);
    expect(pageScripts.length).toBeGreaterThan(0);
    for (const src of pageScripts) new Function(src);
    expect(html).not.toContain("importScripts");
    expect(html).not.toContain("maplibre-gl-csp-worker.js");
    expect(html).not.toContain("unpkg.com");
    expect(html).toContain("preserveDrawingBuffer");
    expect(html).toContain("STREET_ZOOM = 17");
    expect(html).toContain('cluster: true');
    expect(html).toContain("addImage");
    expect(html).toContain('"leaf"');
    expect(html).toContain('"cactus"');
    expect(html).toContain('"text-max-width": 9');
    expect(html).toContain('"text-allow-overlap": overlap');
    expect(html).toContain("text-variable-anchor");
    expect(html).toContain("icon-text-fit");
    expect(html).toContain("label-chip");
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
    expect(html).toContain("function cameraPadding()");
    expect(html).toContain("next.padding = padding");
    expect(html).toContain("frameNeighbors");
    expect(html).toContain("easeCamera(");
    expect(html).toContain("flyCamera(");
    expect(html).toContain("fitCamera(");
    expect(html).toContain("sheetHeight");
    expect(html).toContain("selectedPinRadius");
    expect(html).toContain("labelHeight");
    expect(html).toContain("sheetHeight + reach + edge");
    expect(html).toContain("function neighborLabelAnchor(");
    expect(html).toContain("function selectedChipAnchor(");
    expect(html).not.toContain("const cramped");
    expect(html).toContain("labeledFar = split.far.features");
    expect(html).toContain('["left", "right"]');
    expect(html).toContain("map pin");
    expect(html).toContain("paddingSnapshot");
    expect(html).toContain("nextSheet !== previousSheet");
    expect(html).toContain("symbol-sort-key");
    expect(html).toContain("nearby-body");
    expect(html).toContain("moveLayer");
    expect(html).toContain("function clampMapPadding(");
    expect(html).toContain("function focusPadding(");
    expect(html).toContain("function overlapMeters(");
    expect(html).toContain("close-cluster");
    expect(html).toContain("circle-translate");
    expect(html).toContain('map.on("style.load", rewriteNumericFilters)');
    expect(html).toContain("if (map.isStyleLoaded && map.isStyleLoaded()) rewriteNumericFilters();");
    expect(html).toContain("map.setFilter(layer.id, numericFilter(layer.filter))");
    expect(html).toContain("startMap(STYLE_URL, false)");
    expect(html).not.toContain("[bytecode]");
    expect(html).not.toContain("[native code]");
    expect(html).not.toContain(".toString()");
    expect(html).toContain('type: "log"');
    expect(html).toContain('type: "map-loaded"');
    expect(html).toContain("map-loaded via ");
    expect(html).toContain("markLoaded(\"load\")");
    expect(html).toContain("markLoaded(\"loaded-check\")");
    expect(html).toContain("style.load setFilter done ");
    expect(html).toContain("padding-applied top=");
    expect(html).toContain("pin-tap ");
    expect(html).toContain("cluster-tap list ");
    expect(html).toContain("cluster-tap zoom ");
    expect(html).toContain("noteCamera(reason, next)");
    expect(html).toContain('"initial"');
    expect(html).toContain('"see-where"');
    expect(html).toContain('"center-on-me"');
    expect(html).toContain('"cluster"');
    expect(html).toContain('"selected"');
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

  it("keeps Hermes bytecode out of the WebView page", () => {
    const original = Function.prototype.toString;
    function hermes(body: string) {
      // The test replaces every function's source with Hermes bytecode.
      // eslint-disable-next-line no-extend-native
      Function.prototype.toString = function hermesToString(this: Function) {
        const name = this.name || "anonymous";
        return `function ${name}() { ${body} }`;
      };
    }
    const pin = {
      id: "ocotillo",
      name: "Ocotillo",
      number: 1,
      latitude: 31.89,
      longitude: -110.94,
      color: "#2F5D3A",
    };
    let bytecodeHtml = "";
    let nativeHtml = "";
    try {
      hermes("[bytecode]");
      bytecodeHtml = withoutMapLibre(buildMapHtml([pin]));
      hermes("[native code]");
      nativeHtml = withoutMapLibre(buildMapHtml([pin]));
    } finally {
      // eslint-disable-next-line no-extend-native
      Function.prototype.toString = original;
    }
    expect(bytecodeHtml).not.toContain("bytecode");
    expect(bytecodeHtml).not.toContain("native code");
    expect(nativeHtml).not.toContain("bytecode");
    expect(nativeHtml).not.toContain("native code");
    expect(bytecodeHtml).toContain('"coalesce"');
    expect(bytecodeHtml).toContain("controlsRight");
    expect(bytecodeHtml).toContain("label-chip");
    expect(bytecodeHtml).toContain('["right", "left", "top", "bottom"]');
    expect(bytecodeHtml).toContain("sheetHeight");
    const paddingLine = bytecodeHtml.split("\n").find((line) => line.includes("const mapPadding"));
    expect(paddingLine).toContain("function mapPadding(chrome)");
    expect(paddingLine ?? "").not.toContain("[bytecode]");
  });

  it("stops clustering at zoom 16 in field check and badges a checked spot", () => {
    const pin = {
      id: "ocotillo",
      name: "Ocotillo",
      number: 1,
      latitude: 31.89,
      longitude: -110.94,
      color: "#2F5D3A",
      checked: true,
    };
    const html = buildMapHtml([pin], { fieldCheck: true });
    expect(html).toContain('"text-allow-overlap": false');
    expect(html).toContain("placeMoveCrosshair");
    expect(html).toContain("setFieldMarks");
    expect(html).toContain("clusterMaxZoom: 15");
    expect(html).toContain("pin-checked");
    expect(html).toContain("width: 48px !important");
    expect(html).toContain(".map-credit { display: none !important; }");
  });
});
