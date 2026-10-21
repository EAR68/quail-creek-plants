/**
 * Point the app at the JPEGs in assets/plants.
 *
 * Photos that still carry GPS, EXIF, or other metadata are re-encoded
 * without it. The script does not resize pictures or draw placeholders.
 * It rewrites src/data/photoManifest.ts from the files that are there.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { photoHasEmbeddedMetadata, stripPhotoMetadata } from "./catalog/stripPhotoMetadata.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const photosDir = path.join(root, "assets", "plants");
const manifestPath = path.join(root, "src", "data", "photoManifest.ts");

const names = (await readdir(photosDir)).filter((name) => name.endsWith(".jpg")).sort();
if (names.length === 0) {
  console.error("No JPEGs in assets/plants.");
  process.exit(1);
}

let stripped = 0;
for (const name of names) {
  const filePath = path.join(photosDir, name);
  const bytes = await readFile(filePath);
  if (await photoHasEmbeddedMetadata(bytes)) {
    await writeFile(filePath, await stripPhotoMetadata(bytes));
    stripped += 1;
  }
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
console.log(
  `Wrote ${names.length} photo requires. Stripped metadata from ${stripped} photo${stripped === 1 ? "" : "s"}.`,
);
