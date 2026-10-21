import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

export const PHOTO_LONG_EDGE = 1600;

type SpotFile = {
  status?: string;
  private_yard?: boolean;
};

type PlantFile = {
  id: string;
  photos?: { file?: string }[];
  locations?: SpotFile[];
};

/** Same object key the app requests from the plant-photos bucket: plant id, then file name. */
export function plantPhotoBucketPath(plantId: string, file: string): string {
  const name = file.trim().replace(/^\/+/, "");
  const parts = name.split("/");
  if (!plantId || !name || parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new Error("Photo path is not safe.");
  }
  if (name.startsWith(`${plantId}/`)) return name;
  return `${plantId}/${name}`;
}

export function isPublicApprovedSpot(spot: SpotFile, yardSpotsPublishable: boolean): boolean {
  const status = spot.status ?? "approved";
  if (status !== "approved") return false;
  if (spot.private_yard === true && !yardSpotsPublishable) return false;
  return true;
}

export async function resizePublicJpeg(bytes: Buffer, longEdge = PHOTO_LONG_EDGE): Promise<Buffer> {
  return sharp(bytes)
    .rotate()
    .resize({ width: longEdge, height: longEdge, fit: "inside", withoutEnlargement: false })
    .jpeg({ quality: 80 })
    .toBuffer();
}

export async function exportPublicPhotos(options: {
  plants: PlantFile[];
  photosDir: string;
  outDir: string;
  yardSpotsPublishable: boolean;
}): Promise<string[]> {
  const written: string[] = [];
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

export async function runExportPhotos(argv: string[]): Promise<void> {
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
  const plants = JSON.parse(await readFile(source, "utf8")) as PlantFile[];
  const written = await exportPublicPhotos({ plants, photosDir, outDir, yardSpotsPublishable });
  console.log(`Wrote ${written.length} photos to ${outDir}.`);
}
