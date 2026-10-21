import type { Client } from "pg";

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
  "private_display",
  "blurred_lat",
  "blurred_lon",
]);

const PHOTO_KEYS = new Set(["file", "caption"]);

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
};

export type LocationPlan = {
  plantId: string;
  lat: number;
  lon: number;
  accuracy: string | null;
  recordedOn: string | null;
  note: string | null;
  pathName: string | null;
  pathNameNote: string | null;
  status: "pending" | "approved";
  statusSpecified: boolean;
  privateYard: boolean;
  privateYardSpecified: boolean;
  privateDisplay: "blur" | "hide" | null;
  privateDisplaySpecified: boolean;
  blurredLat: number | null;
  blurredLon: number | null;
  blurredSpecified: boolean;
};

export type ImportPlan = {
  plants: PlantPlan[];
  photos: PhotoPlan[];
  locations: LocationPlan[];
};

export type ImportOptions = {
  statusWhenMissing: "pending" | "approved";
};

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
      });
    });

    const spotList = jsonList(record.locations, "locations");
    for (const spot of spotList) {
      const item = asRecord(spot, "Location");
      rejectUnknown(item, LOCATION_KEYS, "Location");
      const statusSpecified = Object.prototype.hasOwnProperty.call(item, "status");
      const privateYardSpecified = Object.prototype.hasOwnProperty.call(item, "private_yard");
      const privateDisplaySpecified = Object.prototype.hasOwnProperty.call(item, "private_display");
      const blurredSpecified =
        Object.prototype.hasOwnProperty.call(item, "blurred_lat") ||
        Object.prototype.hasOwnProperty.call(item, "blurred_lon");

      let status: "pending" | "approved" = options.statusWhenMissing;
      if (statusSpecified) {
        if (item.status !== "pending" && item.status !== "approved") {
          throw new Error('Location status must be "pending" or "approved".');
        }
        status = item.status;
      }

      let privateYard = false;
      if (privateYardSpecified) {
        if (typeof item.private_yard !== "boolean") {
          throw new Error("private_yard must be true or false.");
        }
        privateYard = item.private_yard;
      }

      let privateDisplay: "blur" | "hide" | null = null;
      if (privateDisplaySpecified) {
        if (item.private_display !== "blur" && item.private_display !== "hide") {
          throw new Error('private_display must be "blur" or "hide".');
        }
        privateDisplay = item.private_display;
      }
      if (privateDisplay && !privateYard) {
        throw new Error("private_display is only for a private yard.");
      }

      let blurredLat: number | null = null;
      let blurredLon: number | null = null;
      if (blurredSpecified) {
        if (!Object.prototype.hasOwnProperty.call(item, "blurred_lat") || !Object.prototype.hasOwnProperty.call(item, "blurred_lon")) {
          throw new Error("A blurred spot needs both blurred_lat and blurred_lon.");
        }
        blurredLat = coordinate(item.blurred_lat, "blurred_lat");
        blurredLon = coordinate(item.blurred_lon, "blurred_lon");
      }

      locations.push({
        plantId: id,
        lat: coordinate(item.lat, "lat"),
        lon: coordinate(item.lon, "lon"),
        accuracy: optionalText(item.accuracy, "accuracy"),
        recordedOn: optionalText(item.date, "date"),
        note: optionalText(item.note, "note"),
        pathName: optionalText(item.pathName, "pathName"),
        pathNameNote: optionalText(item.pathName_note, "pathName_note"),
        status,
        statusSpecified,
        privateYard,
        privateYardSpecified,
        privateDisplay,
        privateDisplaySpecified,
        blurredLat,
        blurredLon,
        blurredSpecified,
      });
    }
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
  await client.query("begin");
  try {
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
        `insert into photos (plant_id, file, caption, sort_order)
         values ($1, $2, $3, $4)
         on conflict (plant_id, file) do update set
           caption = excluded.caption,
           sort_order = excluded.sort_order`,
        [photo.plantId, photo.file, photo.caption, photo.sortOrder],
      );
    }

    for (const spot of plan.locations) {
      await client.query(
        `insert into plant_locations (
           plant_id, lat, lon, accuracy, recorded_on, note, path_name, path_name_note,
           status, private_yard, private_display, blurred_lat, blurred_lon
         ) values (
           $1, $2::numeric(10, 6), $3::numeric(10, 6), $4, $5, $6, $7, $8,
           $9, $10, $11, $12::numeric(10, 6), $13::numeric(10, 6)
         )
         on conflict (plant_id, lat, lon) do update set
           accuracy = excluded.accuracy,
           recorded_on = excluded.recorded_on,
           note = excluded.note,
           path_name = excluded.path_name,
           path_name_note = excluded.path_name_note,
           status = case when $14::boolean then excluded.status else plant_locations.status end,
           private_yard = case when $15::boolean then excluded.private_yard else plant_locations.private_yard end,
           private_display = case when $16::boolean then excluded.private_display else plant_locations.private_display end,
           blurred_lat = case when $17::boolean then excluded.blurred_lat else plant_locations.blurred_lat end,
           blurred_lon = case when $17::boolean then excluded.blurred_lon else plant_locations.blurred_lon end,
           updated_at = now()`,
        [
          spot.plantId,
          decimal(spot.lat),
          decimal(spot.lon),
          spot.accuracy,
          spot.recordedOn,
          spot.note,
          spot.pathName,
          spot.pathNameNote,
          spot.status,
          spot.privateYard,
          spot.privateDisplay,
          spot.blurredLat === null ? null : decimal(spot.blurredLat),
          spot.blurredLon === null ? null : decimal(spot.blurredLon),
          spot.statusSpecified,
          spot.privateYardSpecified,
          spot.privateDisplaySpecified,
          spot.blurredSpecified,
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
