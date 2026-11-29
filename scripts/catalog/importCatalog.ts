import { YARD_EXACT_SPOT_BODY, YARD_EXACT_SPOT_HEADING } from "../../src/data/yardExactSpotCopy";

type QueryResult<T extends Record<string, unknown> = Record<string, unknown>> = {
  rows: T[];
};

/** Enough of a node-postgres client for the import. This branch does not open a database. */
type Client = {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<QueryResult<T>>;
};

const PLANT_KEYS = new Set([
  "id",
  "common_name",
  "other_names",
  "scientific_name",
  "family",
  "native_status",
  "id_confidence",
  "id_notes",
  "bloom_season",
  "wildlife_value",
  "care_notes",
  "safety_notes",
  "fun_facts",
  "daily_facts",
  "description",
  "photos",
  "invasive_notes",
  "edibility_people",
  "toxicity_people",
  "toxicity_dogs",
  "seasonal_calendar",
  "life_cycle",
  "uses_human",
  "uses_wildlife",
  "history",
  "locations",
  "sources",
  "category",
  "life_cycle_type",
  "summary",
  "caution",
  "look_closer",
  "species_unconfirmed",
  "speciesUnconfirmed",
  "species-unconfirmed",
]);

const LOCATION_KEYS = new Set([
  "lat",
  "lon",
  "accuracy",
  "date",
  "note",
  "pathName",
  "pathName_note",
  "status",
  "private_yard",
  "id",
  "private_note",
  "species_unconfirmed",
  "speciesUnconfirmed",
  "species-unconfirmed",
]);

const PHOTO_KEYS = new Set(["file", "caption", "location_id"]);

export type PlantPlan = {
  id: string;
  commonName: string;
  otherNames: string[];
  scientificName: string | null;
  family: string | null;
  nativeStatus: string | null;
  idConfidence: string | null;
  idNotes: string | null;
  bloomSeason: string | null;
  wildlifeValue: string | null;
  careNotes: string | null;
  safetyNotes: string | null;
  funFacts: string[];
  dailyFacts: string[];
  description: string | null;
  invasiveNotes: string | null;
  edibilityPeople: string | null;
  toxicityPeople: string | null;
  toxicityDogs: string | null;
  seasonalCalendar: string | null;
  lifeCycle: string | null;
  usesHuman: string | null;
  usesWildlife: string | null;
  history: string | null;
  sources: unknown[];
  category: string | null;
  lifeCycleType: string | null;
  summary: string | null;
  caution: string | null;
  lookCloser: unknown[];
};

export type PhotoPlan = {
  plantId: string;
  file: string;
  caption: string;
  sortOrder: number;
  locationId: string | null;
};

export type LocationPlan = {
  id: string;
  plantId: string;
  lat: number;
  lon: number;
  accuracy: string | null;
  recordedOn: string | null;
  publicNote: string | null;
  privateNote: string | null;
  pathName: string | null;
  pathNameNote: string | null;
  status: "pending" | "approved";
  statusSpecified: boolean;
  privateYard: boolean;
  privateYardSpecified: boolean;
  /** True only for `--clear-yard`. The file cannot clear a yard flag. */
  clearYard: boolean;
  speciesUnconfirmed: boolean;
};

export type ImportPlan = {
  plants: PlantPlan[];
  photos: PhotoPlan[];
  locations: LocationPlan[];
};

export type ImportOptions = {
  statusWhenMissing: "pending" | "approved";
  /** Location ids to approve. Every other spot stays pending unless it was already approved. */
  approveIds?: readonly string[];
  /** Approve every spot that is not a private yard. Yard spots stay pending. */
  approveAllNonYard?: boolean;
  /** Location ids whose private_yard flag may be cleared. Nothing else clears it. */
  clearYardIds?: readonly string[];
};

const SPECIES_FLAG_KEYS = ["species_unconfirmed", "speciesUnconfirmed", "species-unconfirmed"] as const;

export type ImportArgs = {
  source: string;
  approve: string[];
  approveAllNonYard: boolean;
  clearYard: string[];
};

/** `--source` defaults to the bundled catalog. `--approve` is a list of location ids. */
export function parseImportArgs(argv: readonly string[], defaultSource: string): ImportArgs {
  const approve: string[] = [];
  const clearYard: string[] = [];
  let source = defaultSource;
  let approveAllNonYard = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--approve-all-non-yard") {
      approveAllNonYard = true;
      continue;
    }
    if (arg === "--clear-yard" || arg.startsWith("--clear-yard=")) {
      const inline = arg === "--clear-yard" ? "" : arg.slice("--clear-yard=".length);
      const values = inline ? [inline] : [];
      if (!inline) {
        while (argv[index + 1] && !argv[index + 1].startsWith("--")) {
          values.push(argv[++index]);
        }
      }
      const ids = values.flatMap((value) => value.split(",").map((id) => id.trim()).filter(Boolean));
      if (!ids.length) throw new Error("--clear-yard needs location ids.");
      clearYard.push(...ids);
      continue;
    }
    if (arg === "--source" || arg.startsWith("--source=")) {
      const value = arg === "--source" ? argv[++index] : arg.slice("--source=".length);
      if (!value) throw new Error("--source needs a catalog file.");
      source = value;
      continue;
    }
    if (arg === "--approve" || arg.startsWith("--approve=")) {
      const inline = arg === "--approve" ? "" : arg.slice("--approve=".length);
      const values = inline ? [inline] : [];
      if (!inline) {
        while (argv[index + 1] && !argv[index + 1].startsWith("--")) {
          values.push(argv[++index]);
        }
      }
      const ids = values.flatMap((value) => value.split(",").map((id) => id.trim()).filter(Boolean));
      if (!ids.length) throw new Error("--approve needs location ids.");
      approve.push(...ids);
      continue;
    }
    throw new Error(`Unknown argument "${arg}".`);
  }
  return { source, approve, approveAllNonYard, clearYard };
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function rejectUnknown(record: Record<string, unknown>, allowed: Set<string>, label: string) {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      throw new Error(`${label} field "${key}" is not in the catalog tables.`);
    }
  }
}

function optionalText(value: unknown, label: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Error(`${label} must be text.`);
  return value;
}

function stringList(value: unknown, label: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${label} must be a list of text.`);
  }
  return value;
}

function jsonList(value: unknown, label: string): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`);
  return value;
}

function speciesFlag(record: Record<string, unknown>): boolean | null {
  let found: boolean | null = null;
  for (const key of SPECIES_FLAG_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    if (typeof record[key] !== "boolean") throw new Error("species_unconfirmed must be true or false.");
    found = record[key];
  }
  return found;
}

function coordinate(value: unknown, label: string): number {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(number)) throw new Error(`${label} must be a number.`);
  return number;
}

export function planCatalogImport(catalog: unknown, options: ImportOptions): ImportPlan {
  if (!Array.isArray(catalog)) throw new Error("The catalog must be a list of plants.");
  const plants: PlantPlan[] = [];
  const photos: PhotoPlan[] = [];
  const locations: LocationPlan[] = [];

  for (const entry of catalog) {
    const record = asRecord(entry, "Plant");
    rejectUnknown(record, PLANT_KEYS, "Plant");
    const id = optionalText(record.id, "Plant id");
    const commonName = optionalText(record.common_name, "Plant common_name");
    if (!id || !commonName) throw new Error("Each plant needs an id and a common_name.");

    plants.push({
      id,
      commonName,
      otherNames: stringList(record.other_names, "other_names"),
      scientificName: optionalText(record.scientific_name, "scientific_name"),
      family: optionalText(record.family, "family"),
      nativeStatus: optionalText(record.native_status, "native_status"),
      idConfidence: optionalText(record.id_confidence, "id_confidence"),
      idNotes: optionalText(record.id_notes, "id_notes"),
      bloomSeason: optionalText(record.bloom_season, "bloom_season"),
      wildlifeValue: optionalText(record.wildlife_value, "wildlife_value"),
      careNotes: optionalText(record.care_notes, "care_notes"),
      safetyNotes: optionalText(record.safety_notes, "safety_notes"),
      funFacts: stringList(record.fun_facts, "fun_facts"),
      dailyFacts: stringList(record.daily_facts, "daily_facts"),
      description: optionalText(record.description, "description"),
      invasiveNotes: optionalText(record.invasive_notes, "invasive_notes"),
      edibilityPeople: optionalText(record.edibility_people, "edibility_people"),
      toxicityPeople: optionalText(record.toxicity_people, "toxicity_people"),
      toxicityDogs: optionalText(record.toxicity_dogs, "toxicity_dogs"),
      seasonalCalendar: optionalText(record.seasonal_calendar, "seasonal_calendar"),
      lifeCycle: optionalText(record.life_cycle, "life_cycle"),
      usesHuman: optionalText(record.uses_human, "uses_human"),
      usesWildlife: optionalText(record.uses_wildlife, "uses_wildlife"),
      history: optionalText(record.history, "history"),
      sources: jsonList(record.sources, "sources"),
      category: optionalText(record.category, "category"),
      lifeCycleType: optionalText(record.life_cycle_type, "life_cycle_type"),
      summary: optionalText(record.summary, "summary"),
      caution: optionalText(record.caution, "caution"),
      lookCloser: jsonList(record.look_closer, "look_closer"),
    });

    const photoList = jsonList(record.photos, "photos");
    photoList.forEach((photo, index) => {
      const item = asRecord(photo, "Photo");
      rejectUnknown(item, PHOTO_KEYS, "Photo");
      const file = optionalText(item.file, "Photo file");
      if (!file) throw new Error(`Plant ${id} has a photo without a file name.`);
      photos.push({
        plantId: id,
        file,
        caption: optionalText(item.caption, "Photo caption") ?? "",
        sortOrder: index,
        locationId: optionalText(item.location_id, "Photo location_id"),
      });
    });

    const plantUnconfirmed = speciesFlag(record) === true;
    const spotList = jsonList(record.locations, "locations");
    spotList.forEach((spot, index) => {
      const item = asRecord(spot, "Location");
      rejectUnknown(item, LOCATION_KEYS, "Location");
      const hasStatus = Object.prototype.hasOwnProperty.call(item, "status");
      const privateYardSpecified = Object.prototype.hasOwnProperty.call(item, "private_yard");
      const explicitId = optionalText(item.id, "Location id")?.trim() ?? "";
      if (!explicitId) {
        throw new Error(`Plant ${id} spot ${index + 1} needs an id.`);
      }
      const locationId = explicitId;

      let status: "pending" | "approved" = options.statusWhenMissing;
      let statusSpecified = false;
      if (hasStatus) {
        if (item.status !== "pending" && item.status !== "approved") {
          throw new Error('Location status must be "pending" or "approved".');
        }
        if (item.status === "pending") {
          status = "pending";
          statusSpecified = true;
        }
      }
      if (options.approveIds?.includes(locationId)) {
        status = "approved";
        statusSpecified = true;
      }

      let privateYard = false;
      if (privateYardSpecified) {
        if (typeof item.private_yard !== "boolean") {
          throw new Error("private_yard must be true or false.");
        }
        privateYard = item.private_yard;
      }
      const clearYard = (options.clearYardIds ?? []).includes(locationId);
      if (clearYard) privateYard = false;
      if (clearYard) {
        status = "pending";
        statusSpecified = true;
      } else if (options.approveAllNonYard && !privateYard) {
        status = "approved";
        statusSpecified = true;
      }

      const locationFlag = speciesFlag(item);
      locations.push({
        id: locationId,
        plantId: id,
        lat: coordinate(item.lat, "lat"),
        lon: coordinate(item.lon, "lon"),
        accuracy: optionalText(item.accuracy, "accuracy"),
        recordedOn: optionalText(item.date, "date"),
        publicNote: optionalText(item.note, "note"),
        privateNote: optionalText(item.private_note, "private_note"),
        pathName: optionalText(item.pathName, "pathName"),
        pathNameNote: optionalText(item.pathName_note, "pathName_note"),
        status,
        statusSpecified,
        privateYard,
        privateYardSpecified,
        clearYard,
        speciesUnconfirmed: locationFlag === null ? plantUnconfirmed : locationFlag,
      });
    });
  }

  const seenSpotIds = new Map<string, string>();
  for (const spot of locations) {
    const previousPlant = seenSpotIds.get(spot.id);
    if (previousPlant) {
      throw new Error(
        `Spot ${spot.id} is listed more than once, on ${previousPlant} and ${spot.plantId}.`,
      );
    }
    seenSpotIds.set(spot.id, spot.plantId);
  }

  const knownIds = new Set(locations.map((location) => location.id).filter((id): id is string => Boolean(id)));
  for (const approveId of options.approveIds ?? []) {
    if (!knownIds.has(approveId)) throw new Error(`Location "${approveId}" is not in the catalog.`);
  }
  for (const clearId of options.clearYardIds ?? []) {
    if (!knownIds.has(clearId)) throw new Error(`Location "${clearId}" is not in the catalog.`);
  }

  return { plants, photos, locations };
}

function decimal(value: number): string {
  return value.toFixed(6);
}

export async function importCatalog(
  client: Client,
  catalog: unknown,
  options: ImportOptions,
): Promise<{ plants: number; photos: number; locations: number }> {
  const plan = planCatalogImport(catalog, options);
  if (plan.locations.some((spot) => spot.privateYard)) {
    console.log(YARD_EXACT_SPOT_HEADING);
    console.log(YARD_EXACT_SPOT_BODY);
  }
  await client.query("begin");
  try {
    if (plan.locations.length > 0) {
      const existing = await client.query<{ id: string; plant_id: string }>(
        "select id, plant_id from plant_locations where id = any($1::text[])",
        [plan.locations.map((spot) => spot.id)],
      );
      for (const row of existing.rows) {
        const spot = plan.locations.find((item) => item.id === row.id);
        if (spot && spot.plantId !== row.plant_id) {
          throw new Error(`Spot ${row.id} already belongs to ${row.plant_id}.`);
        }
      }
    }

    for (const plant of plan.plants) {
      await client.query(
        `insert into plants (
           id, common_name, other_names, scientific_name, family, native_status,
           id_confidence, id_notes, bloom_season, wildlife_value, care_notes, safety_notes,
           fun_facts, daily_facts, description, invasive_notes, edibility_people,
           toxicity_people, toxicity_dogs, seasonal_calendar, life_cycle, uses_human,
           uses_wildlife, history, sources, category, life_cycle_type, summary, caution,
           look_closer
         ) values (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11, $12,
           $13, $14, $15, $16, $17,
           $18, $19, $20, $21, $22,
           $23, $24, $25::jsonb, $26, $27, $28, $29,
           $30::jsonb
         )
         on conflict (id) do update set
           common_name = excluded.common_name,
           other_names = excluded.other_names,
           scientific_name = excluded.scientific_name,
           family = excluded.family,
           native_status = excluded.native_status,
           id_confidence = excluded.id_confidence,
           id_notes = excluded.id_notes,
           bloom_season = excluded.bloom_season,
           wildlife_value = excluded.wildlife_value,
           care_notes = excluded.care_notes,
           safety_notes = excluded.safety_notes,
           fun_facts = excluded.fun_facts,
           daily_facts = excluded.daily_facts,
           description = excluded.description,
           invasive_notes = excluded.invasive_notes,
           edibility_people = excluded.edibility_people,
           toxicity_people = excluded.toxicity_people,
           toxicity_dogs = excluded.toxicity_dogs,
           seasonal_calendar = excluded.seasonal_calendar,
           life_cycle = excluded.life_cycle,
           uses_human = excluded.uses_human,
           uses_wildlife = excluded.uses_wildlife,
           history = excluded.history,
           sources = excluded.sources,
           category = excluded.category,
           life_cycle_type = excluded.life_cycle_type,
           summary = excluded.summary,
           caution = excluded.caution,
           look_closer = excluded.look_closer,
           updated_at = now()`,
        [
          plant.id,
          plant.commonName,
          plant.otherNames,
          plant.scientificName,
          plant.family,
          plant.nativeStatus,
          plant.idConfidence,
          plant.idNotes,
          plant.bloomSeason,
          plant.wildlifeValue,
          plant.careNotes,
          plant.safetyNotes,
          plant.funFacts,
          plant.dailyFacts,
          plant.description,
          plant.invasiveNotes,
          plant.edibilityPeople,
          plant.toxicityPeople,
          plant.toxicityDogs,
          plant.seasonalCalendar,
          plant.lifeCycle,
          plant.usesHuman,
          plant.usesWildlife,
          plant.history,
          JSON.stringify(plant.sources),
          plant.category,
          plant.lifeCycleType,
          plant.summary,
          plant.caution,
          JSON.stringify(plant.lookCloser),
        ],
      );
    }

    for (const photo of plan.photos) {
      await client.query(
        `insert into photos (plant_id, file, caption, sort_order, location_id)
         values ($1, $2, $3, $4, $5)
         on conflict (plant_id, file) do update set
           caption = excluded.caption,
           sort_order = excluded.sort_order,
           location_id = excluded.location_id`,
        [photo.plantId, photo.file, photo.caption, photo.sortOrder, photo.locationId],
      );
    }

    for (const spot of plan.locations) {
      await client.query(
        `insert into plant_locations (
           id, plant_id, lat, lon, accuracy, recorded_on, public_note, private_note,
           path_name, path_name_note, status, private_yard, species_unconfirmed
         ) values (
           $1, $2, $3::numeric(10, 6), $4::numeric(10, 6), $5, $6, $7, $8,
           $9, $10, $11, $12, $13
         )
         on conflict (id) do update set
           lat = excluded.lat,
           lon = excluded.lon,
           accuracy = excluded.accuracy,
           recorded_on = excluded.recorded_on,
           public_note = case
             when plant_locations.public_note is null or btrim(plant_locations.public_note) = ''
               then excluded.public_note
             else plant_locations.public_note
           end,
           private_note = case
             when plant_locations.private_note is null or btrim(plant_locations.private_note) = ''
               then excluded.private_note
             else plant_locations.private_note
           end,
           path_name = excluded.path_name,
           path_name_note = excluded.path_name_note,
           species_unconfirmed = excluded.species_unconfirmed,
           status = case
             when $16::boolean then 'pending'
             when plant_locations.lat is distinct from excluded.lat
               or plant_locations.lon is distinct from excluded.lon then 'pending'
             when plant_locations.private_yard = true then plant_locations.status
             when plant_locations.status = 'approved' then plant_locations.status
             when $14::boolean then excluded.status
             else plant_locations.status
           end,
           private_yard = case
             when $16::boolean then false
             when $15::boolean and excluded.private_yard then true
             else plant_locations.private_yard
           end,
           owner_ok_at = case when $16::boolean then null else plant_locations.owner_ok_at end,
           owner_ok_by = case when $16::boolean then null else plant_locations.owner_ok_by end,
           updated_at = now()`,
        [
          spot.id,
          spot.plantId,
          decimal(spot.lat),
          decimal(spot.lon),
          spot.accuracy,
          spot.recordedOn,
          spot.publicNote,
          spot.privateNote,
          spot.pathName,
          spot.pathNameNote,
          spot.status,
          spot.privateYard,
          spot.speciesUnconfirmed,
          spot.statusSpecified,
          spot.privateYardSpecified,
          spot.clearYard,
        ],
      );
    }

    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  }

  return {
    plants: plan.plants.length,
    photos: plan.photos.length,
    locations: plan.locations.length,
  };
}
