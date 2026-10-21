import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export type StoredLocation = {
  plantId: string;
  lat: string;
  lon: string;
  status: "pending" | "approved";
  privateYard: boolean;
  privateDisplay: "blur" | "hide" | null;
  blurredLat: string | null;
  blurredLon: string | null;
  blurRadiusM: string | null;
  accuracy: string | null;
  recordedOn: string | null;
  note: string | null;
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

function blurAccuracy(maximumM: number): string {
  if (!Number.isFinite(maximumM) || maximumM <= 0) {
    throw new Error("The blur maximum must be a positive number of meters.");
  }
  return `Approximate, within ${String(maximumM)} meters`;
}

function publicSpot(location: StoredLocation, blurMaximumM: number): Record<string, unknown> {
  if (location.status !== "approved") return {};
  if (location.privateYard && location.privateDisplay === "hide") return {};
  if (location.privateYard && location.privateDisplay !== "blur") return {};

  if (!location.privateYard) {
    const spot: Record<string, unknown> = {
      lat: coordinate(location.lat),
      lon: coordinate(location.lon),
      approximate: false,
    };
    if (location.accuracy) spot.accuracy = location.accuracy;
    if (location.recordedOn) spot.date = location.recordedOn;
    if (location.note) spot.note = location.note;
    if (location.pathName) spot.pathName = location.pathName;
    if (location.pathNameNote) spot.pathName_note = location.pathNameNote;
    return spot;
  }

  if (!location.blurredLat || !location.blurredLon) {
    throw new Error(
      `Plant ${location.plantId} is blurred but has no stored blurred point. Publish will not invent one.`,
    );
  }
  return {
    lat: coordinate(location.blurredLat),
    lon: coordinate(location.blurredLon),
    approximate: true,
    accuracy: blurAccuracy(blurMaximumM),
  };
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

export function buildPublicCatalog(input: {
  plants: PlantRow[];
  photos: StoredPhoto[];
  locations: StoredLocation[];
  photoBytes: Map<string, Uint8Array>;
  version: number;
  publishedAt: string;
  publishedBy: string;
  blurMaximumM: number;
}): PublicRelease {
  const publishedBy = input.publishedBy.trim();
  if (!publishedBy) throw new Error("A published catalog needs the name of who published it.");
  if (!Number.isInteger(input.version) || input.version < 1) {
    throw new Error("Catalog version must be 1 or more.");
  }
  blurAccuracy(input.blurMaximumM);

  const photosByPlant = new Map<string, StoredPhoto[]>();
  for (const photo of input.photos) {
    const list = photosByPlant.get(photo.plantId) ?? [];
    list.push(photo);
    photosByPlant.set(photo.plantId, list);
  }
  for (const list of photosByPlant.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.file.localeCompare(b.file));
  }

  const spotsByPlant = new Map<string, Array<Record<string, unknown>>>();
  for (const location of input.locations) {
    const spot = publicSpot(location, input.blurMaximumM);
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
    const relative = `photos/${photo.file}`;
    photoFiles.set(relative, bytes);
    manifestPhotos.push({
      path: relative,
      file: photo.file,
      sha256: sha256(bytes),
      bytes: bytes.byteLength,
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
      `select plant_id, lat::text, lon::text, status, private_yard, private_display,
              blurred_lat::text, blurred_lon::text, blur_radius_m::text,
              accuracy, recorded_on::text, note, path_name, path_name_note
       from plant_locations`,
    );
    const versionRows = await client.query(
      "select coalesce(max(version), 0) + 1 as version from catalog_releases",
    );
    const maximumRows = await client.query(
      "select catalog_blur_radius_m()::text as blur_maximum_m",
    );
    const version = Number(versionRows.rows[0]?.version ?? 1);
    const blurMaximumM = Number(maximumRows.rows[0]?.blur_maximum_m);
    const publishedAt = options.publishedAt ?? new Date().toISOString();
    const photoBytes = new Map<string, Uint8Array>();
    for (const photo of photoRows.rows) {
      const file = String(photo.file);
      if (!photoBytes.has(file)) photoBytes.set(file, options.readPhoto(file));
    }

    const release = buildPublicCatalog({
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
        privateDisplay:
          row.private_display === "blur" || row.private_display === "hide"
            ? row.private_display
            : null,
        blurredLat: text(row.blurred_lat),
        blurredLon: text(row.blurred_lon),
        blurRadiusM: text(row.blur_radius_m),
        accuracy: text(row.accuracy),
        recordedOn: text(row.recorded_on),
        note: text(row.note),
        pathName: text(row.path_name),
        pathNameNote: text(row.path_name_note),
      })),
      photoBytes,
      version,
      publishedAt,
      publishedBy: options.publishedBy,
      blurMaximumM,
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
