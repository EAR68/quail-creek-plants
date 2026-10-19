import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const version = "5.6.1";
const js = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.js", "utf8");
const css = readFileSync("node_modules/maplibre-gl/dist/maplibre-gl.css", "utf8");
const jsSha = createHash("sha256").update(js).digest("hex");
const cssSha = createHash("sha256").update(css).digest("hex");
const out = `// Generated from the npm package maplibre-gl@${version}
// (dist/maplibre-gl.js and dist/maplibre-gl.css).
// Inlined into the map WebView so a release build does not fetch the library.
// Regenerate with: node scripts/pin-maplibre.mjs
export const MAPLIBRE_VERSION = ${JSON.stringify(version)};
export const MAPLIBRE_JS_SHA256 = ${JSON.stringify(jsSha)};
export const MAPLIBRE_CSS_SHA256 = ${JSON.stringify(cssSha)};
export const MAPLIBRE_JS = ${JSON.stringify(js)};
export const MAPLIBRE_CSS = ${JSON.stringify(css)};
`;
writeFileSync("src/vendor/maplibre-gl-5.6.1.ts", out);
console.log(`pinned maplibre-gl@${version}`);
console.log(`maplibre-gl.js  ${jsSha}`);
console.log(`maplibre-gl.css ${cssSha}`);
