import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";

/**
 * Font stacks the style's glyph server (tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf,
 * from styles/liberty) serves. Checked 30 Nov 2026: these three return 200 for 0-255,
 * 9472-9727 and 9984-10239; MapLibre's default stack "Open Sans Regular,Arial Unicode MS
 * Regular" returns 404 for every range (VC53-03).
 */
const SERVED_FONTS = ["Noto Sans Regular", "Noto Sans Bold", "Noto Sans Italic"];
/** Non-ASCII characters drawn as map text, each checked in the Noto Sans Bold glyph ranges. "◷" (U+25F7) is not in them. */
const SERVED_SYMBOLS = ["✓"];

const html = buildMapHtml(
  [{ id: "ocotillo", name: "Ocotillo", number: 1, latitude: 31.89368, longitude: -110.94342, color: "#2F5D3A", glyph: "🌵" }],
  { fieldCheck: true },
);

/** The `{ ... }` block that starts at `from`. */
function blockAt(source: string, from: number): string {
  const start = source.indexOf("{", from);
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("unbalanced block");
}

function symbolLayers(): { id: string; block: string }[] {
  const layers: { id: string; block: string }[] = [];
  let at = html.indexOf("addLayer(");
  while (at >= 0) {
    const block = blockAt(html, at);
    if (/type:\s*"symbol"/.test(block)) {
      const id = /id:\s*("[^"]+"|[\w.]+)/.exec(block)?.[1] ?? "?";
      // A layout built by a helper: check the helper's body.
      const helper = /layout:\s*(\w+)\(/.exec(block)?.[1];
      const body = helper ? blockAt(html, html.indexOf(`function ${helper}(`)) : block;
      layers.push({ id, block: body });
    }
    at = html.indexOf("addLayer(", at + 1);
  }
  return layers;
}

describe("VC53-03: every symbol layer with text names a font the glyph server has", () => {
  it("LABEL_FONT is a served stack", () => {
    const font = /const LABEL_FONT = (\[[^\]]*\]);/.exec(html)?.[1];
    expect(font).toBeTruthy();
    for (const name of JSON.parse(font!) as string[]) expect(SERVED_FONTS).toContain(name);
  });

  it("no symbol layer with a text-field leaves text-font unset (MapLibre would ask for a stack that 404s)", () => {
    const layers = symbolLayers();
    expect(layers.map((layer) => layer.id)).toEqual(expect.arrayContaining(['"pin-checked"', '"cluster-count"']));
    const missing = layers.filter((layer) => /"text-field"/.test(layer.block) && !/"text-font":\s*LABEL_FONT/.test(layer.block)).map((layer) => layer.id);
    expect(missing).toEqual([]);
  });

  it("text drawn on the map only uses characters the served fonts have", () => {
    const literals = [...html.matchAll(/"text-field":\s*"([^"]*)"/g)].map((match) => match[1]);
    for (const text of literals) {
      for (const char of text) {
        if (char.charCodeAt(0) < 0x80) continue;
        expect(SERVED_SYMBOLS, `"${char}" in a text-field`).toContain(char);
      }
    }
  });
});
