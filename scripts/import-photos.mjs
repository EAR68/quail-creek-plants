#!/usr/bin/env node
/**
 * Make phone photos the right size for the app.
 *
 * Put the original photos in photo-originals/ (or pass another folder).
 * Each file must use the name from catalog/plants.json, for example
 * ocotillo_1_habit.jpg.
 *
 *   npm run import-photos
 *   npm run import-photos -- ./photo-originals
 *
 * The script writes:
 *   assets/photos/<file>.jpg    up to 1600 pixels on the long side
 *   assets/thumbs/<file>.jpg    up to 480 pixels on the long side
 *   src/data/photoManifest.ts   so the app can find the pictures
 *
 * If an original is missing, it keeps the current picture, or draws a
 * labeled placeholder. Placeholders are not real photographs.
 * GPS data is not copied into the app pictures.
 */

import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const catalogPath = path.join(root, "catalog", "plants.json");
const photosDir = path.join(root, "assets", "photos");
const thumbsDir = path.join(root, "assets", "thumbs");
const manifestPath = path.join(root, "src", "data", "photoManifest.ts");
const placeholderListPath = path.join(photosDir, "placeholders.json");
const originalsDir = path.resolve(root, process.argv[2] || "photo-originals");

const PALETTES = [
  { background: "#F3D2B0", ground: "#E2B07A", leaf: "#3D5C45", accent: "#8C3418" },
  { background: "#E4EBD4", ground: "#CDB98A", leaf: "#23402C", accent: "#C4622D" },
  { background: "#F6E3C4", ground: "#D7B48A", leaf: "#4E6B3A", accent: "#6B3A6B" },
  { background: "#F8D7C8", ground: "#E2C09A", leaf: "#2F4A34", accent: "#8C3418" },
  { background: "#E7E2C9", ground: "#D2BE96", leaf: "#3E5A40", accent: "#1D4E89" },
];

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const jobs = [];
for (const plant of catalog) {
  const photos = Array.isArray(plant.photos) ? plant.photos : [];
  photos.forEach((photo, index) => {
    const filename =
      typeof photo === "string"
        ? photo.trim()
        : photo && typeof photo === "object" && typeof photo.file === "string"
          ? photo.file.trim()
          : "";
    if (!filename) return;
    const caption =
      photo && typeof photo === "object" && typeof photo.caption === "string" ? photo.caption.trim() : "";
    jobs.push({
      filename,
      caption,
      commonName: String(plant.common_name ?? plant.id ?? "Plant"),
      plantId: String(plant.id ?? "plant"),
      index,
    });
  });
}

await mkdir(photosDir, { recursive: true });
await mkdir(thumbsDir, { recursive: true });

let placeholderNames = new Set();
try {
  const existing = JSON.parse(await readFile(placeholderListPath, "utf8"));
  if (Array.isArray(existing)) placeholderNames = new Set(existing.filter((name) => typeof name === "string"));
} catch {
  placeholderNames = new Set(jobs.map((job) => job.filename));
}

let imported = 0;
let drawn = 0;
let kept = 0;

for (const job of jobs) {
  const original = await findOriginal(originalsDir, job.filename);
  const fullPath = path.join(photosDir, jpgName(job.filename));
  const thumbPath = path.join(thumbsDir, jpgName(job.filename));

  if (original) {
    await resizePhoto(original, fullPath, 1600);
    await resizePhoto(original, thumbPath, 480);
    placeholderNames.delete(job.filename);
    imported += 1;
    console.log(`imported ${job.filename}`);
    continue;
  }

  try {
    await readFile(fullPath);
    await readFile(thumbPath);
    kept += 1;
    continue;
  } catch {
    // Draw a placeholder below.
  }

  const png = await placeholderImage(job);
  await sharp(png).jpeg({ quality: 82 }).toFile(fullPath);
  await sharp(png).resize({ width: 480, height: 480, fit: "inside" }).jpeg({ quality: 78 }).toFile(thumbPath);
  placeholderNames.add(job.filename);
  drawn += 1;
  console.log(`placeholder ${job.filename}`);
}

await writeFile(
  placeholderListPath,
  `${JSON.stringify([...placeholderNames].sort(), null, 2)}\n`,
);
await writeFile(manifestPath, manifestSource(jobs, placeholderNames));
await writeIcons();

console.log(
  `Done. ${imported} imported, ${drawn} new placeholders, ${kept} left as they were.`,
);
console.log("Originals folder:", originalsDir);

function jpgName(filename) {
  return filename.replace(/\.[^.]+$/, ".jpg");
}

async function findOriginal(folder, filename) {
  const candidates = [
    path.join(folder, filename),
    path.join(folder, jpgName(filename)),
    path.join(folder, filename.replace(/\.jpg$/i, ".jpeg")),
    path.join(folder, filename.replace(/\.jpg$/i, ".png")),
    path.join(folder, filename.replace(/\.jpg$/i, ".heic")),
  ];
  for (const candidate of candidates) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      // Try the next spelling.
    }
  }
  return null;
}

async function resizePhoto(input, output, size) {
  await sharp(input)
    .rotate()
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(output);
}

function shotLabel(filename) {
  const base = filename.replace(/\.[^.]+$/, "");
  const parts = base.split("_");
  return (parts[parts.length - 1] || "photo").replace(/-/g, " ");
}

function wrap(text, max) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > max && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function xml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function placeholderImage(job) {
  const palette = PALETTES[job.index % PALETTES.length];
  const nameLines = wrap(job.commonName, 24);
  const nameSvg = nameLines
    .map(
      (line, index) =>
        `<text x="600" y="${300 + index * 64}" text-anchor="middle" font-size="54" font-weight="700" fill="#1C140E" font-family="DejaVu Sans, sans-serif">${xml(line)}</text>`,
    )
    .join("");
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1200" height="900" viewBox="0 0 1200 900" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="900" fill="${palette.background}"/>
  <rect y="640" width="1200" height="260" fill="${palette.ground}"/>
  <circle cx="980" cy="150" r="64" fill="#E39B4D"/>
  <ellipse cx="600" cy="560" rx="190" ry="110" fill="${palette.leaf}"/>
  <rect x="574" y="640" width="52" height="90" rx="8" fill="#6B3E2A"/>
  <circle cx="520" cy="500" r="28" fill="${palette.accent}"/>
  <circle cx="680" cy="520" r="22" fill="${palette.accent}"/>
  <text x="600" y="150" text-anchor="middle" font-size="64" font-weight="700" fill="#1C140E" font-family="DejaVu Sans, sans-serif">PLACEHOLDER</text>
  <text x="600" y="210" text-anchor="middle" font-size="32" fill="#1C140E" font-family="DejaVu Sans, sans-serif">Not a real photo</text>
  ${nameSvg}
  <text x="600" y="820" text-anchor="middle" font-size="36" fill="#1C140E" font-family="DejaVu Sans, sans-serif">${xml(job.caption || shotLabel(job.filename))}</text>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function manifestSource(photoJobs, placeholders) {
  const lines = photoJobs.map((job) => {
    const file = jpgName(job.filename);
    const placeholder = placeholders.has(job.filename) ? "true" : "false";
    return `  ${JSON.stringify(job.filename)}: {
    full: require("../../assets/photos/${file}"),
    thumb: require("../../assets/thumbs/${file}"),
    placeholder: ${placeholder},
  },`;
  });
  return `/* Generated by scripts/import-photos.mjs. Do not edit by hand. */

export type PhotoAsset = {
  full: number;
  thumb: number;
  placeholder: boolean;
};

export const photoAssets: Record<string, PhotoAsset> = {
${lines.join("\n")}
};
`;
}

async function writeIcons() {
  const images = path.join(root, "assets", "images");
  await mkdir(images, { recursive: true });
  const icon = iconSvg("#23402C");
  const foreground = iconSvg("none");
  await sharp(Buffer.from(icon)).resize(1024, 1024).png().toFile(path.join(images, "icon.png"));
  await sharp(Buffer.from(foreground)).resize(1024, 1024).png().toFile(path.join(images, "adaptive-icon.png"));
  await sharp(Buffer.from(icon)).resize(512, 512).png().toFile(path.join(images, "splash-icon.png"));
  await sharp(Buffer.from(icon)).resize(48, 48).png().toFile(path.join(images, "favicon.png"));
}

function iconSvg(background) {
  const backdrop = background === "none" ? "" : `<rect width="1024" height="1024" fill="${background}"/>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="1024" height="1024" viewBox="0 0 1024 1024" xmlns="http://www.w3.org/2000/svg">
  ${backdrop}
  <g fill="none" stroke="#F6F0E4" stroke-width="28" stroke-linecap="round">
    <path d="M512 820 C500 620 430 460 390 300"/>
    <path d="M512 820 C506 600 470 430 455 250"/>
    <path d="M512 820 L512 230"/>
    <path d="M512 820 C518 600 554 430 569 250"/>
    <path d="M512 820 C524 620 594 460 634 300"/>
  </g>
  <g fill="#C4622D">
    <circle cx="390" cy="300" r="34"/>
    <circle cx="455" cy="250" r="34"/>
    <circle cx="512" cy="230" r="38"/>
    <circle cx="569" cy="250" r="34"/>
    <circle cx="634" cy="300" r="34"/>
  </g>
</svg>`;
}
