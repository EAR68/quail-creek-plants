import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { plantPhotoBucketPath } from "@/services/stagingCatalog";
import {
  PHOTO_LONG_EDGE,
  exportPublicPhotos,
  isPublicApprovedSpot,
  plantPhotoBucketPath as exportedPath,
  spotStatus,
} from "@/services/exportPlantPhotos.mjs";

async function taggedJpeg(): Promise<Buffer> {
  const plain = await sharp({
    create: { width: 2000, height: 1000, channels: 3, background: { r: 12, g: 70, b: 36 } },
  })
    .jpeg()
    .toBuffer();
  const exif = {
    IFD0: { ImageDescription: "secret-phone-model" },
    GPSInfo: {
      GPSLatitudeRef: "N",
      GPSLatitude: "31/1,53/1,37/1",
      GPSLongitudeRef: "W",
      GPSLongitude: "110/1,56/1,33/1",
    },
  };
  type MetadataExif = NonNullable<Parameters<ReturnType<typeof sharp>["withMetadata"]>[0]>["exif"];
  return sharp(plain)
    .withMetadata({ exif: exif as unknown as MetadataExif })
    .jpeg()
    .toBuffer();
}

describe("export public plant photos", () => {
  it("P2-04 treats a missing spot status as pending, never approved", async () => {
    expect(spotStatus({})).toBe("pending");
    expect(spotStatus({ private_yard: false })).toBe("pending");
    expect(spotStatus({ status: "pending" })).toBe("pending");
    expect(spotStatus({ status: "approved" })).toBe("approved");
    const runtime = readFileSync("src/services/exportPlantPhotos.mjs", "utf8");
    expect(runtime).toMatch(/status \?\? ["']pending["']/);
    expect(runtime).not.toMatch(/status \?\? ["']approved["']/);

    expect(isPublicApprovedSpot({}, false)).toBe(false);
    expect(isPublicApprovedSpot({ status: "pending", private_yard: false }, false)).toBe(false);
    expect(isPublicApprovedSpot({ private_yard: false }, false)).toBe(false);
    expect(isPublicApprovedSpot({ status: "", private_yard: false }, false)).toBe(false);
    expect(isPublicApprovedSpot({ status: "approved", private_yard: false }, false)).toBe(true);
    expect(isPublicApprovedSpot({ status: "approved", private_yard: true }, false)).toBe(false);
    expect(isPublicApprovedSpot({ status: "approved", private_yard: true }, true)).toBe(true);

    const source = await taggedJpeg();
    const root = mkdtempSync(path.join(tmpdir(), "qc-photos-"));
    const photos = path.join(root, "photos");
    const out = path.join(root, "out");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(photos, { recursive: true });
    writeFileSync(path.join(photos, "public.jpg"), source);
    try {
      const written = await exportPublicPhotos({
        plants: [
          {
            id: "unstated",
            photos: [{ file: "public.jpg" }],
            locations: [{ private_yard: false }],
          },
        ],
        photosDir: photos,
        outDir: out,
        yardSpotsPublishable: false,
      });
      expect(written).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("P2-03 runs the photo export with Node 20, without type stripping", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { scripts: Record<string, string> };
    expect(pkg.scripts["export-photos"]).toBe("node scripts/export-photos.mjs");
    const cli = readFileSync("scripts/export-photos.mjs", "utf8");
    expect(cli).not.toMatch(/strip-types|\.ts/);
    expect(cli).toContain("../src/services/exportPlantPhotos.mjs");
    const runtime = readFileSync("src/services/exportPlantPhotos.mjs", "utf8");
    expect(runtime).not.toMatch(/status \?\? ["']approved["']/);
  });

  it("writes stripped 1600px JPEGs only for public approved spots", async () => {
    const source = await taggedJpeg();
    const before = await sharp(source).metadata();
    expect(before.exif).toBeTruthy();
    expect(source.includes(Buffer.from("secret-phone-model"))).toBe(true);

    const root = mkdtempSync(path.join(tmpdir(), "qc-photos-"));
    const photos = path.join(root, "photos");
    const out = path.join(root, "out");
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(photos, { recursive: true });
    for (const name of ["public.jpg", "pending.jpg", "yard.jpg", "shared.jpg"]) {
      writeFileSync(path.join(photos, name), source);
    }

    const plants = [
      {
        id: "public-plant",
        photos: [{ file: "public.jpg" }, { file: "shared.jpg" }],
        locations: [
          { status: "pending", private_yard: true },
          { status: "approved", private_yard: false },
        ],
      },
      {
        id: "pending-plant",
        photos: [{ file: "pending.jpg" }],
        locations: [{ status: "pending", private_yard: false }],
      },
      {
        id: "yard-plant",
        photos: [{ file: "yard.jpg" }],
        locations: [{ status: "approved", private_yard: true }],
      },
    ];

    try {
      const hidden = await exportPublicPhotos({
        plants,
        photosDir: photos,
        outDir: out,
        yardSpotsPublishable: false,
      });
      expect(hidden.sort()).toEqual(["public-plant/public.jpg", "public-plant/shared.jpg"]);
      expect(exportedPath("public-plant", "public.jpg")).toBe(plantPhotoBucketPath("public-plant", "public.jpg"));
      const written = walk(out).sort();
      expect(written).toEqual(["public-plant/public.jpg", "public-plant/shared.jpg"]);
      expect(written.some((file) => file.includes("pending") || file.includes("yard"))).toBe(false);

      for (const relative of written) {
        const bytes = readFileSync(path.join(out, relative));
        const meta = await sharp(bytes).metadata();
        expect(meta.exif, relative).toBeUndefined();
        expect(bytes.includes(Buffer.from("secret-phone-model"))).toBe(false);
        expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(PHOTO_LONG_EDGE);
      }

      const publishedYard = await exportPublicPhotos({
        plants,
        photosDir: photos,
        outDir: path.join(root, "yard-on"),
        yardSpotsPublishable: true,
      });
      expect(publishedYard.sort()).toEqual([
        "public-plant/public.jpg",
        "public-plant/shared.jpg",
        "yard-plant/yard.jpg",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

function walk(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, name.name);
    if (name.isDirectory()) files.push(...walk(full).map((file) => path.join(name.name, file)));
    else files.push(name.name);
  }
  return files;
}
