import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  MAPLIBRE_CSS,
  MAPLIBRE_CSS_SHA256,
  MAPLIBRE_JS,
  MAPLIBRE_JS_SHA256,
  MAPLIBRE_VERSION,
} from "@/vendor/maplibre-gl-5.6.1";

describe("bundled maplibre", () => {
  it("matches the maplibre-gl@5.6.1 dist files byte for byte", () => {
    const js = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.js", "utf8");
    const css = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.css", "utf8");
    expect(MAPLIBRE_VERSION).toBe("5.6.1");
    expect(MAPLIBRE_JS_SHA256).toBe("b5a34e6930ff937dbbb9eec8892cffb80ba473cce88ae5ca8c4654432f5f0ebc");
    expect(MAPLIBRE_CSS_SHA256).toBe("792ac997dcf6ae6f643eb4e2dee4630c85e7056526bd8fb85ffe83c67d6c41b4");
    expect(createHash("sha256").update(js).digest("hex")).toBe(MAPLIBRE_JS_SHA256);
    expect(createHash("sha256").update(css).digest("hex")).toBe(MAPLIBRE_CSS_SHA256);
    expect(MAPLIBRE_JS).toBe(js);
    expect(MAPLIBRE_CSS).toBe(css);
  });
});
