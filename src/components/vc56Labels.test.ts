import { describe, expect, it } from "vitest";

import { buildMapHtml } from "@/components/mapHtml";

const pins = [
  { id: "tecoma-orange-jubilee", name: "Orange Jubilee (Orange Bells)", number: 1, latitude: 31.893806, longitude: -110.942689, color: "#2F5D3A", glyph: "x" },
  { id: "tecoma-orange-jubilee", name: "Orange Jubilee (Orange Bells)", number: 2, latitude: 31.893887, longitude: -110.942415, color: "#2F5D3A", glyph: "x" },
];

function block(html: string, start: string): string {
  const at = html.indexOf(start);
  return html.slice(at, html.indexOf("};", at));
}

describe("vc56 item 3: plant name labels never draw on top of each other", () => {
  const html = buildMapHtml(pins as never);
  it("the name layer drops a colliding label (allow-overlap false, text-optional true) and keeps the served font", () => {
    const layout = block(html, "function labelLayout(overlap, sortKey)");
    expect(layout).toContain('"text-allow-overlap": overlap');
    expect(layout).toContain('"text-optional": true');
    expect(layout).toContain('"text-font": LABEL_FONT');
    expect(html).toMatch(/layout: labelLayout\(false\)/);
    expect(html).toContain("Noto Sans Bold");
  });
  it("the selected plant's label always shows and blocks its neighbours (allow-overlap true, ignore-placement false)", () => {
    const layout = block(html, "function selectedLabelLayout()");
    expect(layout).toContain('"text-allow-overlap": true');
    expect(layout).toContain('"text-ignore-placement": false');
    expect(layout).toContain('"icon-ignore-placement": false');
  });
});
