import sharp from "sharp";

/** Re-encode a photo so GPS, EXIF, and other metadata are gone. */
export async function stripPhotoMetadata(bytes: Uint8Array): Promise<Buffer> {
  return sharp(bytes).rotate().jpeg().toBuffer();
}

export async function photoHasEmbeddedMetadata(bytes: Uint8Array): Promise<boolean> {
  if (Buffer.from(bytes).includes(Buffer.from("Exif\0\0"))) return true;
  const meta = await sharp(bytes).metadata();
  return Boolean(meta.exif || meta.xmp || meta.iptc || meta.icc || meta.tifftagPhotoshop);
}
