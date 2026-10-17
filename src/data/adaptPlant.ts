import { cleanList, cleanText, formatCatalogDate } from "@/data/text";
import {
  LIFE_HABITS,
  type LifeHabit,
  type LookCloser,
  type PlantCaution,
  type PlantLocation,
  type PlantPhoto,
  type PlantSection,
  type PlantSource,
  type PlantView,
  type SearchTag,
  type SectionGroup,
} from "@/data/types";

/**
 * Turns catalog/plants.json into the screens' view model.
 * Field names follow catalog/README.md. Use catalog fields directly
 * when they exist. Do not invent facts.
 */

const CATEGORY_LABELS: Record<string, string> = {
  "cactus/succulent": "Cactus/Succulent",
  tree: "Tree",
  shrub: "Shrub",
  "wildflower/ornamental": "Wildflower/Ornamental",
  grass: "Grass",
};

const CONFIDENCE: Record<string, string> = {
  high: "We're confident in this name.",
  "medium-high": "We're fairly confident in this name.",
  medium:
    "This is our best match from the photos. Read the notes below before you decide.",
  low: "We're not sure of this name. Use the notes below and check the plant in person.",
};

export function adaptCatalog(input: unknown): PlantView[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item) => adaptPlant(item))
    .filter((plant): plant is PlantView => plant !== undefined)
    .sort((a, b) => a.commonName.localeCompare(b.commonName, "en"));
}

export function adaptPlant(input: unknown): PlantView | undefined {
  if (!input || typeof input !== "object") return undefined;
  const record = input as Record<string, unknown>;
  const id = cleanText(record.id);
  const commonName = cleanText(record.common_name);
  if (!id || !commonName) return undefined;

  const native = deriveNative(cleanText(record.native_status) ?? "");
  const lifeCycle = cleanText(record.life_cycle_type);
  const wildlife = combineWildlife(
    cleanText(record.wildlife_value),
    cleanText(record.uses_wildlife),
  );
  const searchTags = adaptSearchTags(record.search_tags);

  return {
    id,
    commonName,
    otherNames: cleanList(record.other_names),
    scientificName: cleanText(record.scientific_name),
    family: cleanText(record.family),
    category: categoryFromCatalog(record.category),
    habits: habitsFromLifeCycleType(lifeCycle),
    lifeCycle,
    native,
    nativeLabel: native ? "Native" : "Planted",
    nativeStatus: cleanText(record.native_status),
    confidence: confidenceLine(record.id_confidence),
    summary: cleanText(record.summary),
    dailyFacts: cleanList(record.daily_facts),
    description: cleanText(record.description),
    bloomSeason: cleanText(record.bloom_season),
    funFacts: cleanList(record.fun_facts),
    wildlife,
    edible: isEdible(record.edibility_people),
    attractsWildlife: Boolean(wildlife),
    caution: cautionFromCatalog(record.caution),
    lookCloser: adaptLookCloser(record.look_closer),
    photos: adaptPhotos(record.photos),
    locations: adaptLocations(record.locations),
    sections: adaptSections(record, wildlife),
    sources: adaptSources(record.sources),
    ...(searchTags ? { searchTags } : {}),
  };
}

/** Optional curator tags. Bad entries are skipped. The field may be absent. */
function adaptSearchTags(value: unknown): SearchTag[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: SearchTag[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const label = cleanText(record.label);
    const kind = record.kind === "are" || record.kind === "attract" ? record.kind : undefined;
    if (!label || !kind) continue;
    tags.push({ label, kind, terms: cleanList(record.terms) });
  }
  return tags.length > 0 ? tags : undefined;
}

/** Catalog category is one of the README values. Unknown labels are kept as written. */
export function categoryFromCatalog(value: unknown): string | undefined {
  const raw = cleanText(value);
  if (!raw) return undefined;
  return CATEGORY_LABELS[raw.toLowerCase()] ?? raw;
}

/** Filter tags come from life_cycle_type, not from the long life_cycle essay. */
export function habitsFromLifeCycleType(value: string | undefined): LifeHabit[] {
  if (!value) return [];
  const habits: LifeHabit[] = [];
  if (/\bperennial\b/i.test(value)) habits.push("perennial");
  if (/\bannual\b/i.test(value) && !/\bperennial\b/i.test(value)) habits.push("annual");
  if (/\bevergreen\b/i.test(value)) habits.push("evergreen");
  if (/\bdeciduous\b/i.test(value)) habits.push("deciduous");
  return habits.filter((habit) => LIFE_HABITS.includes(habit));
}

/**
 * Native or planted still comes from native_status. The catalog has no
 * separate yes/no field for it.
 */
export function deriveNative(nativeStatus: string): boolean {
  if (/not native/i.test(nativeStatus)) return false;
  if (/^native\b/i.test(nativeStatus)) return true;
  if (/\bnative to (?:arizona|az|the sonoran)\b/i.test(nativeStatus)) return true;
  if (/\bplanted\b/i.test(nativeStatus)) return false;
  return false;
}

/** The caution line is the catalog's caution field. Do not build a new one. */
export function cautionFromCatalog(value: unknown): PlantCaution | undefined {
  const summary = cleanText(value);
  if (!summary) return undefined;
  const level = /^DANGER\b/i.test(summary) ? "danger" : "caution";
  return { level, summary };
}

function isEdible(value: unknown): boolean {
  const text = cleanText(value);
  if (!text) return false;
  if (/\b(do not eat|don't eat|not a food|not edible|poison)/i.test(text)) return false;
  return /\b(edible|can be eaten|people eat|eaten as)\b/i.test(text);
}

function confidenceLine(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return CONFIDENCE[value.trim().toLowerCase()];
}

function combineWildlife(short: string | undefined, longer: string | undefined): string | undefined {
  if (short && longer) {
    if (longer.includes(short) || short.includes(longer)) {
      return longer.length >= short.length ? longer : short;
    }
    return `${short}\n\n${longer}`;
  }
  return short ?? longer;
}

function adaptLookCloser(value: unknown): LookCloser[] {
  if (!Array.isArray(value)) return [];
  const entries: LookCloser[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const prompt = cleanText(record.prompt);
    if (!prompt || !Array.isArray(record.months)) continue;
    const months = record.months.filter(
      (month): month is number =>
        typeof month === "number" && Number.isInteger(month) && month >= 1 && month <= 12,
    );
    if (months.length === 0) continue;
    entries.push({ months, prompt });
  }
  return entries;
}

function adaptPhotos(value: unknown): PlantPhoto[] {
  if (!Array.isArray(value)) return [];
  const photos: PlantPhoto[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const file = cleanText(record.file);
    if (!file) continue;
    photos.push({ file, caption: cleanText(record.caption) ?? "Photo" });
  }
  return photos;
}

function adaptLocations(value: unknown): PlantLocation[] {
  if (!Array.isArray(value)) return [];
  const locations: PlantLocation[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const latitude = numberOrUndefined(record.lat);
    const longitude = numberOrUndefined(record.lon);
    if (latitude === undefined || longitude === undefined) continue;
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) continue;
    const note = cleanText(record.note);
    const recordedOn = formatCatalogDate(record.date);
    const pathName = cleanText(record.pathName);
    const pathNameNote = cleanText(record.pathName_note);
    locations.push({
      latitude,
      longitude,
      ...(note ? { note } : {}),
      ...(recordedOn ? { recordedOn } : {}),
      ...(pathName ? { pathName } : {}),
      ...(pathNameNote ? { pathNameNote } : {}),
    });
  }
  return locations;
}

function numberOrUndefined(value: unknown): number | undefined {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}

function adaptSections(record: Record<string, unknown>, wildlife: string | undefined): PlantSection[] {
  const sections: PlantSection[] = [];
  const add = (group: SectionGroup, id: string, title: string, value: unknown) => {
    const body = cleanText(value);
    if (!body) return;
    sections.push({ group, id, title, body });
  };

  add("description", "description", "Description", record.description);
  add("description", "identify", "How to tell it apart", record.id_notes);
  if (cleanList(record.fun_facts).length > 0) {
    sections.push({
      group: "description",
      id: "facts",
      title: "Good to know",
      body: cleanList(record.fun_facts).map((fact) => `• ${fact}`).join("\n"),
    });
  }

  add("life", "life", "How it grows", record.life_cycle);
  add("life", "season", "Through the year", record.seasonal_calendar);
  add("life", "care", "Care", record.care_notes);

  add("uses", "uses", "How people have used it", record.uses_human);
  add("uses", "edibility", "Can people eat it?", record.edibility_people);
  add("uses", "toxicity-people", "If a person eats it", record.toxicity_people);
  add("uses", "toxicity-dogs", "If a dog eats it", record.toxicity_dogs);
  add("uses", "safety", "Safety", record.safety_notes);

  add("history", "history", "Local history", record.history);
  add("wildlife", "wildlife", "Wildlife", wildlife);
  add("more", "native", "Native or planted", record.native_status);
  add("more", "invasive", "Does it spread?", record.invasive_notes);
  return sections;
}

function adaptSources(value: unknown): PlantSource[] {
  if (!Array.isArray(value)) return [];
  const sources: PlantSource[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const title = cleanText(record.title);
    const url = typeof record.url === "string" ? record.url.trim() : "";
    if (!title || !/^https?:\/\//i.test(url)) continue;
    sources.push({ title, url });
  }
  return sources;
}
