import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

export const PHOTO_LONG_EDGE = 1600;

/** Same object key the app requests from the plant-photos bucket: plant id, then file name. */
export function plantPhotoBucketPath(plantId, file) {
  const name = file.trim().replace(/^\/+/, "");
  const parts = name.split("/");
  if (!plantId || !name || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("Photo path is not safe.");
  }
  if (name.startsWith(`${plantId}/`)) return name;
  return `${plantId}/${name}`;
}

/** A missing status is pending. Pending is never approved. */
export function spotStatus(spot) {
  return spot.status ?? "pending";
}

/** Photos ship only for an approved public spot. */
export function isPublicApprovedSpot(spot, yardSpotsPublishable) {
  if (spotStatus(spot) !== "approved") return false;
  if (spot.private_yard === true && !yardSpotsPublishable) return false;
  return true;
}

export async function resizePublicJpeg(bytes, longEdge = PHOTO_LONG_EDGE) {
  return sharp(bytes)
    .rotate()
    .resize({ width: longEdge, height: longEdge, fit: "inside", withoutEnlargement: false })
    .jpeg({ quality: 80 })
    .toBuffer();
}

export async function exportPublicPhotos(options) {
  const written = [];
  for (const plant of options.plants) {
    const spots = plant.locations ?? [];
    if (!spots.some((spot) => isPublicApprovedSpot(spot, options.yardSpotsPublishable))) continue;
    for (const photo of plant.photos ?? []) {
      if (!photo.file) continue;
      const relative = plantPhotoBucketPath(plant.id, photo.file);
      const bytes = await readFile(path.join(options.photosDir, path.basename(photo.file)));
      const jpeg = await resizePublicJpeg(bytes);
      const target = path.join(options.outDir, ...relative.split("/"));
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, jpeg);
      written.push(relative);
    }
  }
  return written;
}

export async function runExportPhotos(argv) {
  let source = "catalog/plants.json";
  let photosDir = "assets/plants";
  let outDir = "dist/plant-photos";
  let yardSpotsPublishable = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--source") source = argv[(index += 1)] ?? source;
    else if (arg === "--photos") photosDir = argv[(index += 1)] ?? photosDir;
    else if (arg === "--out") outDir = argv[(index += 1)] ?? outDir;
    else if (arg === "--yard-spots-publishable") yardSpotsPublishable = true;
    else throw new Error(`Unknown argument ${arg ?? ""}.`);
  }
  const plants = JSON.parse(await readFile(source, "utf8"));
  const written = await exportPublicPhotos({ plants, photosDir, outDir, yardSpotsPublishable });
  console.log(`Wrote ${written.length} photos to ${outDir}.`);
}
