import { createHash } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildPublicCatalog } from "./publishCatalog";

function exifEntry(tag: number, type: number, count: number, value: Buffer) {
  const entry = Buffer.alloc(12);
  entry.writeUInt16LE(tag, 0);
  entry.writeUInt16LE(type, 2);
  entry.writeUInt32LE(count, 4);
  value.copy(entry, 8);
  return entry;
}

function u32(value: number) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

/** A real JPEG whose EXIF records GPS, the time, and the phone model. */
async function jpegWithGps(): Promise<Buffer> {
  const description = Buffer.from("GPS 31.893794,-110.942873\0");
  const make = Buffer.from("Pixel\0");
  const model = Buffer.from("Phone\0");
  const latRef = Buffer.from("N\0\0\0");
  const lonRef = Buffer.from("W\0\0\0");
  const rational = (numerator: number, denominator: number) => {
    const bytes = Buffer.alloc(8);
    bytes.writeUInt32LE(numerator);
    bytes.writeUInt32LE(denominator, 4);
    return bytes;
  };
  const latitude = Buffer.concat([rational(31, 1), rational(53, 1), rational(0, 1)]);
  const longitude = Buffer.concat([rational(110, 1), rational(56, 1), rational(0, 1)]);
  const ifd0Size = 2 + 4 * 12 + 4;
  let cursor = 8 + ifd0Size;
  const descriptionAt = cursor;
  cursor += description.length;
  const makeAt = cursor;
  cursor += make.length;
  const modelAt = cursor;
  cursor += model.length;
  const gpsAt = cursor;
  cursor += 2 + 4 * 12 + 4;
  const latitudeAt = cursor;
  cursor += latitude.length;
  const longitudeAt = cursor;
  cursor += longitude.length;

  const tiff = Buffer.alloc(cursor);
  tiff.write("II", 0, "ascii");
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(4, 8);
  let at = 10;
  exifEntry(0x010e, 2, description.length, u32(descriptionAt)).copy(tiff, at);
  at += 12;
  exifEntry(0x010f, 2, make.length, u32(makeAt)).copy(tiff, at);
  at += 12;
  exifEntry(0x0110, 2, model.length, u32(modelAt)).copy(tiff, at);
  at += 12;
  exifEntry(0x8825, 4, 1, u32(gpsAt)).copy(tiff, at);
  at += 12;
  tiff.writeUInt32LE(0, at);
  description.copy(tiff, descriptionAt);
  make.copy(tiff, makeAt);
  model.copy(tiff, modelAt);
  tiff.writeUInt16LE(4, gpsAt);
  let gps = gpsAt + 2;
  exifEntry(0x0001, 2, 2, latRef).copy(tiff, gps);
  gps += 12;
  exifEntry(0x0002, 5, 3, u32(latitudeAt)).copy(tiff, gps);
  gps += 12;
  exifEntry(0x0003, 2, 2, lonRef).copy(tiff, gps);
  gps += 12;
  exifEntry(0x0004, 5, 3, u32(longitudeAt)).copy(tiff, gps);
  gps += 12;
  tiff.writeUInt32LE(0, gps);
  latitude.copy(tiff, latitudeAt);
  longitude.copy(tiff, longitudeAt);

  const payload = Buffer.concat([Buffer.from("Exif\0\0"), tiff]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1.writeUInt16BE(0xffe1, 0);
  app1.writeUInt16BE(payload.length + 2, 2);
  payload.copy(app1, 4);
  const jpeg = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 12, g: 40, b: 20 } },
  })
    .jpeg()
    .toBuffer();
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}

const cleanJpeg = Buffer.from(
  "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAwT/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCbAFAH/9k=",
  "base64",
);
const photoBytes = new Map<string, Uint8Array>([
  ["ocotillo_1_habit.jpg", cleanJpeg],
  ["yard_1.jpg", cleanJpeg],
]);

function location(overrides: Record<string, unknown>) {
  return {
    plantId: "ocotillo",
    lat: "31.893680",
    lon: "-110.943424",
    status: "approved" as const,
    privateYard: false,
    ownerOkAt: null,
    ownerOkBy: null,
    accuracy: "photo GPS",
    recordedOn: "2026-10-10",
    note: "On the path",
    pathName: "North Oak Hill Lane",
    pathNameNote: "Nearest named road",
    ...overrides,
  };
}

const plants = [
  {
    id: "ocotillo",
    common_name: "Ocotillo",
    other_names: ["Coachwhip"],
    scientific_name: "Fouquieria splendens",
    family: null,
    native_status: null,
    id_confidence: null,
    id_notes: null,
    bloom_season: null,
    wildlife_value: null,
    care_notes: null,
    safety_notes: null,
    fun_facts: [],
    daily_facts: ["A tall desert plant."],
    description: null,
    invasive_notes: null,
    edibility_people: null,
    toxicity_people: null,
    toxicity_dogs: null,
    seasonal_calendar: null,
    life_cycle: null,
    uses_human: null,
    uses_wildlife: null,
    history: null,
    sources: [],
    category: "shrub",
    life_cycle_type: null,
    summary: "Tall whips with red flowers.",
    caution: null,
    look_closer: [{ months: [4], prompt: "Look for red tips." }],
  },
  {
    id: "yard-plant",
    common_name: "Yard Plant",
    other_names: [],
    scientific_name: null,
    family: null,
    native_status: null,
    id_confidence: null,
    id_notes: null,
    bloom_season: null,
    wildlife_value: null,
    care_notes: null,
    safety_notes: null,
    fun_facts: [],
    daily_facts: [],
    description: null,
    invasive_notes: null,
    edibility_people: null,
    toxicity_people: null,
    toxicity_dogs: null,
    seasonal_calendar: null,
    life_cycle: null,
    uses_human: null,
    uses_wildlife: null,
    history: null,
    sources: [],
    category: null,
    life_cycle_type: null,
    summary: null,
    caution: null,
    look_closer: [],
  },
];

const locations = [
  location({ plantId: "ocotillo" }),
  location({
    plantId: "yard-plant",
    lat: "31.111111",
    lon: "-110.222222",
    status: "pending",
    note: "Waiting for Eric",
    pathName: "Pending Lane",
  }),
  location({
    plantId: "yard-plant",
    lat: "31.500000",
    lon: "-110.500000",
    privateYard: true,
    ownerOkAt: "2026-10-21T15:00:00.000Z",
    ownerOkBy: "Casey Owner",
    note: "By the private patio",
    pathName: "North Yard Lane",
    pathNameNote: "View from the path",
    accuracy: "photo GPS",
  }),
];

function publish() {
  return buildPublicCatalog({
    plants,
    photos: [
      { plantId: "ocotillo", file: "ocotillo_1_habit.jpg", caption: "The plant", sortOrder: 0 },
      { plantId: "yard-plant", file: "yard_1.jpg", caption: "A flower", sortOrder: 0 },
    ],
    locations,
    photoBytes,
    version: 3,
    publishedAt: "2026-10-21T12:00:00.000Z",
    publishedBy: "Eric Rosenberg",
    yardSpotsPublishable: true,
  });
}

describe("buildPublicCatalog", () => {
  it("publishes approved yards at the exact spot and drops pending spots", async () => {
    const release = await publish();
    const published = JSON.parse(release.plantsJson) as Array<Record<string, unknown>>;
    const ocotillo = published.find((plant) => plant.id === "ocotillo");
    const yard = published.find((plant) => plant.id === "yard-plant");
    const spots = ocotillo?.locations as Array<Record<string, unknown>>;
    const yardSpots = yard?.locations as Array<Record<string, unknown>>;

    expect(spots).toEqual([
      {
        lat: 31.89368,
        lon: -110.943424,
        species_unconfirmed: false,
        accuracy: "photo GPS",
        date: "2026-10-10",
        pathName: "North Oak Hill Lane",
        pathName_note: "Nearest named road",
        private_yard: false,
      },
    ]);
    expect(yardSpots).toEqual([
      {
        lat: 31.5,
        lon: -110.5,
        species_unconfirmed: false,
        accuracy: "photo GPS",
        date: "2026-10-10",
        pathName: "North Yard Lane",
        pathName_note: "View from the path",
        private_yard: true,
      },
    ]);
    expect(release.plantsJson).not.toContain("31.111111");
    expect(release.plantsJson).not.toContain("-110.222222");
    expect(release.plantsJson).not.toContain("On the path");
    expect(release.plantsJson).not.toContain("private patio");
    expect(release.plantsJson).not.toContain("Casey Owner");
    expect(release.plantsJson).not.toContain("owner_ok");
    expect(release.plantsJson).not.toContain("Pending Lane");
    expect(release.plantsJson).not.toContain("Waiting for Eric");
    expect(release.plantsJson).not.toMatch(/Approximate/);
  });

  it("BE1-16 leaves private-yard spots out of plants.json unless yard_spots_publishable is true", async () => {
    const hidden = await buildPublicCatalog({
      plants,
      photos: [],
      locations,
      photoBytes,
      version: 1,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      yardSpotsPublishable: false,
    } as Parameters<typeof buildPublicCatalog>[0]);
    expect(hidden.plantsJson).not.toContain("31.5");
    expect(hidden.plantsJson).not.toContain("-110.5");
    expect(hidden.plantsJson).toContain("31.89368");
    expect(hidden.locationCount).toBe(1);

    const shown = await buildPublicCatalog({
      plants,
      photos: [],
      locations,
      photoBytes,
      version: 1,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      yardSpotsPublishable: true,
    } as Parameters<typeof buildPublicCatalog>[0]);
    const yard = (JSON.parse(shown.plantsJson) as Array<{ id: string; locations: Array<Record<string, unknown>> }>).find(
      (plant) => plant.id === "yard-plant",
    );
    expect(yard?.locations).toEqual([
      expect.objectContaining({
        lat: 31.5,
        lon: -110.5,
        private_yard: true,
      }),
    ]);
    expect(shown.locationCount).toBe(2);
  });

  it("BE1-17 omits the leftover approximate field", async () => {
    const release = await buildPublicCatalog({
      plants,
      photos: [],
      locations,
      photoBytes,
      version: 1,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      yardSpotsPublishable: true,
    } as Parameters<typeof buildPublicCatalog>[0]);
    expect(release.plantsJson).not.toContain("approximate");
    const published = JSON.parse(release.plantsJson) as Array<{ locations: Array<Record<string, unknown>> }>;
    for (const plant of published) {
      for (const spot of plant.locations) {
        expect(spot).not.toHaveProperty("approximate");
      }
    }
  });

  it("publishes the curator location line as note and keeps private notes and dates out", async () => {
    const release = await buildPublicCatalog({
      plants,
      photos: [],
      locations: [
        location({
          publicNote: "Quail Creek, Sahuarita AZ; average of 3 photos",
          privateNote: "Gate code 1234",
          speciesUnconfirmed: true,
        }),
        location({
          plantId: "yard-plant",
          lat: "31.500000",
          lon: "-110.500000",
          privateYard: true,
          ownerOkAt: "2026-10-21T15:00:00.000Z",
          ownerOkBy: "Casey Owner",
          publicNote: "Quail Creek, Sahuarita AZ; average of 2 photos",
          privateNote: "By the private patio",
          speciesUnconfirmed: false,
        }),
      ],
      photoBytes,
      version: 1,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      yardSpotsPublishable: true,
    } as Parameters<typeof buildPublicCatalog>[0]);
    const published = JSON.parse(release.plantsJson) as Array<{
      id: string;
      locations: Array<Record<string, unknown>>;
    }>;
    const ocotillo = published.find((plant) => plant.id === "ocotillo");
    expect(ocotillo?.locations[0]).toMatchObject({
      note: "Quail Creek, Sahuarita AZ; average of 3 photos",
      species_unconfirmed: true,
    });
    expect(release.plantsJson).not.toContain("Gate code 1234");
    expect(release.plantsJson).not.toContain("private patio");
    expect(release.plantsJson).not.toContain("created_at");
    expect(release.plantsJson).not.toContain("updated_at");
    expect(release.plantsJson).not.toContain("owner_ok");
    expect(release.plantsJson).not.toContain("private_note");
  });

  it("refuses to publish a private yard until the owner has agreed", async () => {
    await expect(
      buildPublicCatalog({
        plants,
        photos: [],
        locations: [
          location({
            plantId: "yard-plant",
            lat: "31.400000",
            lon: "-110.400000",
            privateYard: true,
            ownerOkAt: null,
            ownerOkBy: "Casey Owner",
            note: "By the private patio",
          }),
        ],
        photoBytes,
        version: 1,
        publishedAt: "2026-10-21T12:00:00.000Z",
        publishedBy: "Eric Rosenberg",
        yardSpotsPublishable: true,
      }),
    ).rejects.toThrow(/owner/i);
  });

  it("BE1-23 strips GPS and EXIF from every released photo", async () => {
    const tagged = await jpegWithGps();
    const inputMeta = await sharp(tagged).metadata();
    expect(inputMeta.exif).toBeTruthy();
    expect(tagged.includes(Buffer.from("GPS 31.893794,-110.942873"))).toBe(true);
    expect(tagged.includes(Buffer.from("Pixel"))).toBe(true);

    const release = await buildPublicCatalog({
      plants,
      photos: [
        { plantId: "ocotillo", file: "ocotillo_1_habit.jpg", caption: "The plant", sortOrder: 0 },
        { plantId: "yard-plant", file: "yard_1.jpg", caption: "A flower", sortOrder: 0 },
      ],
      locations,
      photoBytes: new Map([
        ["ocotillo_1_habit.jpg", tagged],
        ["yard_1.jpg", tagged],
      ]),
      version: 1,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      yardSpotsPublishable: false,
    });

    for (const file of ["photos/ocotillo_1_habit.jpg", "photos/yard_1.jpg"]) {
      const released = release.photoFiles.get(file);
      expect(released, file).toBeTruthy();
      const bytes = Buffer.from(released!);
      const meta = await sharp(bytes).metadata();
      expect(meta.exif, file).toBeUndefined();
      expect(meta.xmp, file).toBeUndefined();
      expect(meta.iptc, file).toBeUndefined();
      expect(bytes.includes(Buffer.from("Exif\0\0")), file).toBe(false);
      expect(bytes.includes(Buffer.from("GPS 31.893794,-110.942873")), file).toBe(false);
      expect(bytes.includes(Buffer.from("Pixel")), file).toBe(false);
    }
  });

  it("writes a versioned manifest with photo fingerprints", async () => {
    const release = await publish();
    const manifest = JSON.parse(release.manifestJson) as {
      version: number;
      publishedAt: string;
      publishedBy: string;
      onlineCatalog: boolean;
      plants: { path: string; sha256: string; bytes: number };
      photos: Array<{ path: string; file: string; sha256: string; bytes: number }>;
    };
    const plantsHash = createHash("sha256").update(release.plantsJson).digest("hex");
    const releasedPhoto = release.photoFiles.get("photos/ocotillo_1_habit.jpg")!;
    const photoHash = createHash("sha256").update(releasedPhoto).digest("hex");

    expect(manifest).toMatchObject({
      version: 3,
      publishedAt: "2026-10-21T12:00:00.000Z",
      publishedBy: "Eric Rosenberg",
      onlineCatalog: true,
    });
    expect(manifest.plants).toEqual({
      path: "plants.json",
      sha256: plantsHash,
      bytes: Buffer.byteLength(release.plantsJson),
    });
    expect(manifest.photos).toContainEqual({
      path: "photos/ocotillo_1_habit.jpg",
      file: "ocotillo_1_habit.jpg",
      sha256: photoHash,
      bytes: releasedPhoto.byteLength,
    });
    expect((await sharp(releasedPhoto).metadata()).exif).toBeUndefined();
  });

  it("requires a publisher name", async () => {
    await expect(
      buildPublicCatalog({
        plants: [],
        photos: [],
        locations: [],
        photoBytes,
        version: 1,
        publishedAt: "2026-10-21T12:00:00.000Z",
        publishedBy: "  ",
      }),
    ).rejects.toThrow(/published/i);
  });
});
