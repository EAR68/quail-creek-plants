#!/usr/bin/env node
/**
 * Point the app at the prepared JPEGs in assets/plants.
 *
 * Those files are already sized, with EXIF stripped. This script does not
 * resize them, add metadata, or draw placeholders. It only rewrites
 * src/data/photoManifest.ts from the files that are already there.
 */

import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const photosDir = path.join(root, "assets", "plants");
const manifestPath = path.join(root, "src", "data", "photoManifest.ts");

const names = (await readdir(photosDir)).filter((name) => name.endsWith(".jpg")).sort();
if (names.length === 0) {
  console.error("No JPEGs in assets/plants.");
  process.exit(1);
}

const lines = [
  "/* Real photos from Eric. Metro needs a literal require for each file. */",
  "export type PhotoAsset = number;",
  "",
  "export const photoAssets: Record<string, PhotoAsset> = {",
  ...names.map((name) => `  "${name}": require("../../assets/plants/${name}"),`),
  "};",
  "",
];
await writeFile(manifestPath, lines.join("\n"));
console.log(`Wrote ${names.length} photo requires. Image bytes were left as they are.`);
