import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripPhotoMetadata } from "./stripPhotoMetadata.ts";

export type StoredLocation = {
  plantId: string;
  lat: string;
  lon: string;
  status: "pending" | "approved";
  privateYard: boolean;
  ownerOkAt: string | null;
  ownerOkBy: string | null;
  accuracy: string | null;
  recordedOn: string | null;
  note: string | null;
  publicNote?: string | null;
  speciesUnconfirmed?: boolean;
  pathName: string | null;
  pathNameNote: string | null;
};

export type StoredPhoto = {
  plantId: string;
  file: string;
  caption: string;
  sortOrder: number;
};

type PlantRow = Record<string, unknown>;

export type SqlClient = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
};

export type PublicRelease = {
  plantsJson: string;
  manifestJson: string;
  manifest: {
    version: number;
    publishedAt: string;
    publishedBy: string;
    onlineCatalog: boolean;
    plants: { path: string; sha256: string; bytes: number };
    photos: Array<{ path: string; file: string; sha256: string; bytes: number }>;
  };
  photoFiles: Map<string, Uint8Array>;
  plantCount: number;
  photoCount: number;
  locationCount: number;
};

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function coordinate(value: string): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`Bad coordinate ${value}.`);
  return number;
}

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? value : null;
}

function publicSpot(location: StoredLocation, yardSpotsPublishable: boolean): Record<string, unknown> {
  if (location.status !== "approved") return {};
  if (location.privateYard && !yardSpotsPublishable) return {};
  if (location.privateYard && !location.ownerOkAt?.trim()) {
    throw new Error(
      `Plant ${location.plantId} is a private yard and cannot be published until the owner has agreed.`,
    );
  }

  const spot: Record<string, unknown> = {
    lat: coordinate(location.lat),
    lon: coordinate(location.lon),
    private_yard: location.privateYard,
    species_unconfirmed: location.speciesUnconfirmed === true,
  };
  if (location.accuracy) spot.accuracy = location.accuracy;
  if (location.recordedOn) spot.date = location.recordedOn;
  const publicNote = textOrNull(location.publicNote);
  if (publicNote) spot.note = publicNote;
  if (location.pathName) spot.pathName = location.pathName;
  if (location.pathNameNote) spot.pathName_note = location.pathNameNote;
  return spot;
}

function put(plant: Record<string, unknown>, key: string, value: unknown) {
  if (value === null || value === undefined || value === "") return;
  plant[key] = value;
}

function publicPlant(row: PlantRow, photos: StoredPhoto[], spots: Array<Record<string, unknown>>) {
  const plant: Record<string, unknown> = {};
  put(plant, "id", row.id);
  put(plant, "common_name", row.common_name);
  plant.other_names = Array.isArray(row.other_names) ? row.other_names : [];
  put(plant, "scientific_name", row.scientific_name);
  put(plant, "family", row.family);
  put(plant, "native_status", row.native_status);
  put(plant, "id_confidence", row.id_confidence);
  put(plant, "id_notes", row.id_notes);
  put(plant, "bloom_season", row.bloom_season);
  put(plant, "wildlife_value", row.wildlife_value);
  put(plant, "care_notes", row.care_notes);
  put(plant, "safety_notes", row.safety_notes);
  plant.fun_facts = Array.isArray(row.fun_facts) ? row.fun_facts : [];
  plant.daily_facts = Array.isArray(row.daily_facts) ? row.daily_facts : [];
  put(plant, "description", row.description);
  plant.photos = photos.map((photo) => ({ file: photo.file, caption: photo.caption }));
  put(plant, "invasive_notes", row.invasive_notes);
  put(plant, "edibility_people", row.edibility_people);
  put(plant, "toxicity_people", row.toxicity_people);
  put(plant, "toxicity_dogs", row.toxicity_dogs);
  put(plant, "seasonal_calendar", row.seasonal_calendar);
  put(plant, "life_cycle", row.life_cycle);
  put(plant, "uses_human", row.uses_human);
  put(plant, "uses_wildlife", row.uses_wildlife);
  put(plant, "history", row.history);
  plant.locations = spots;
  plant.sources = Array.isArray(row.sources) ? row.sources : [];
  put(plant, "category", row.category);
  put(plant, "life_cycle_type", row.life_cycle_type);
  put(plant, "summary", row.summary);
  put(plant, "caution", row.caution);
  plant.look_closer = Array.isArray(row.look_closer) ? row.look_closer : [];
  return plant;
}

export async function buildPublicCatalog(input: {
  plants: PlantRow[];
  photos: StoredPhoto[];
  locations: StoredLocation[];
  photoBytes: Map<string, Uint8Array>;
  version: number;
  publishedAt: string;
  publishedBy: string;
  /** Private-yard spots stay out of plants.json until this is true. */
  yardSpotsPublishable?: boolean;
}): Promise<PublicRelease> {
  const publishedBy = input.publishedBy.trim();
  if (!publishedBy) throw new Error("A published catalog needs the name of who published it.");
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new Error("Catalog version must be 1 or more.");
  }

  const photosByPlant = new Map<string, StoredPhoto[]>();
  for (const photo of input.photos) {
    const list = photosByPlant.get(photo.plantId) ?? [];
    list.push(photo);
    photosByPlant.set(photo.plantId, list);
  }
  for (const list of photosByPlant.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.file.localeCompare(b.file));
  }

  const publishYards = input.yardSpotsPublishable === true;
  const spotsByPlant = new Map<string, Array<Record<string, unknown>>>();
  for (const location of input.locations) {
    const spot = publicSpot(location, publishYards);
    if (!("lat" in spot)) continue;
    const list = spotsByPlant.get(location.plantId) ?? [];
    list.push(spot);
    spotsByPlant.set(location.plantId, list);
  }

  const plants = [...input.plants]
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
    .map((plant) =>
      publicPlant(
        plant,
        photosByPlant.get(String(plant.id)) ?? [],
        spotsByPlant.get(String(plant.id)) ?? [],
      ),
    );

  const photoFiles = new Map<string, Uint8Array>();
  const manifestPhotos: PublicRelease["manifest"]["photos"] = [];
  const seen = new Set<string>();
  const orderedPhotos = [...input.photos].sort((a, b) => a.file.localeCompare(b.file));
  for (const photo of orderedPhotos) {
    if (seen.has(photo.file)) continue;
    seen.add(photo.file);
    const bytes = input.photoBytes.get(photo.file);
    if (!bytes) throw new Error(`Missing photo file ${photo.file}.`);
    const stripped = await stripPhotoMetadata(bytes);
    const relative = `photos/${photo.file}`;
    photoFiles.set(relative, stripped);
    manifestPhotos.push({
      path: relative,
      file: photo.file,
      sha256: sha256(stripped),
      bytes: stripped.byteLength,
    });
  }

  const plantsJson = `${JSON.stringify(plants, null, 2)}\n`;
  const plantsBytes = Buffer.from(plantsJson);
  const manifest = {
    version: input.version,
    publishedAt: input.publishedAt,
    publishedBy,
    onlineCatalog: true,
    plants: {
      path: "plants.json",
      sha256: sha256(plantsBytes),
      bytes: plantsBytes.byteLength,
    },
    photos: manifestPhotos,
  };
  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  const locationCount = plants.reduce(
    (sum, plant) => sum + (plant.locations as unknown[]).length,
    0,
  );

  return {
    plantsJson,
    manifestJson,
    manifest,
    photoFiles,
    plantCount: plants.length,
    photoCount: manifestPhotos.length,
    locationCount,
  };
}

function text(value: unknown): string | null {
  return textOrNull(value);
}

export async function publishCatalog(
  client: SqlClient,
  options: {
    outDir: string;
    publishedBy: string;
    publishedAt?: string;
    readPhoto: (file: string) => Uint8Array;
  },
): Promise<{ version: number; outDir: string }> {
  await client.query("begin");
  try {
    const plantRows = await client.query("select * from plants");
    const photoRows = await client.query(
      "select plant_id, file, caption, sort_order from photos",
    );
    const locationRows = await client.query(
      `select plant_id, lat::text, lon::text, status, private_yard, owner_ok_at::text,
              accuracy, recorded_on::text, path_name, path_name_note,
              public_note, species_unconfirmed
       from plant_locations`,
    );
    const settingRows = await client.query(
      "select yard_spots_publishable from catalog_settings limit 1",
    );
    const versionRows = await client.query(
      "select coalesce(max(version), 0) + 1 as version from catalog_releases",
    );
    const version = Number(versionRows.rows[0]?.version ?? 1);
    const publishedAt = options.publishedAt ?? new Date().toISOString();
    const photoBytes = new Map<string, Uint8Array>();
    for (const photo of photoRows.rows) {
      const file = String(photo.file);
      if (!photoBytes.has(file)) photoBytes.set(file, options.readPhoto(file));
    }

    const release = await buildPublicCatalog({
      plants: plantRows.rows,
      photos: photoRows.rows.map((photo) => ({
        plantId: String(photo.plant_id),
        file: String(photo.file),
        caption: String(photo.caption ?? ""),
        sortOrder: Number(photo.sort_order),
      })),
      locations: locationRows.rows.map((row) => ({
        plantId: String(row.plant_id),
        lat: String(row.lat),
        lon: String(row.lon),
        status: row.status === "approved" ? "approved" : "pending",
        privateYard: row.private_yard === true,
        ownerOkAt: text(row.owner_ok_at),
        ownerOkBy: null,
        accuracy: text(row.accuracy),
        recordedOn: text(row.recorded_on),
        note: null,
        publicNote: text(row.public_note),
        speciesUnconfirmed: row.species_unconfirmed === true,
        pathName: text(row.path_name),
        pathNameNote: text(row.path_name_note),
      })),
      photoBytes,
      version,
      publishedAt,
      publishedBy: options.publishedBy,
      yardSpotsPublishable: settingRows.rows[0]?.yard_spots_publishable === true,
    });

    const versionDir = path.join(options.outDir, `v${version}`);
    mkdirSync(path.join(versionDir, "photos"), { recursive: true });
    writeFileSync(path.join(versionDir, "plants.json"), release.plantsJson);
    writeFileSync(path.join(versionDir, "manifest.json"), release.manifestJson);
    for (const [relative, bytes] of release.photoFiles) {
      writeFileSync(path.join(versionDir, relative), bytes);
    }

    const manifestHash = sha256(Buffer.from(release.manifestJson));
    await client.query(
      `insert into catalog_releases (
         version, published_at, published_by, plants_sha256, manifest_sha256,
         plant_count, photo_count, location_count
       ) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        version,
        publishedAt,
        release.manifest.publishedBy,
        release.manifest.plants.sha256,
        manifestHash,
        release.plantCount,
        release.photoCount,
        release.locationCount,
      ],
    );
    await client.query("commit");
    return { version, outDir: versionDir };
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
