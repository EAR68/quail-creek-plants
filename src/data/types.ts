/**
 * View model for the app. The catalog file uses the field names in
 * catalog/README.md. Screens read this shape instead.
 */

export const CATEGORIES = [
  "Cactus/Succulent",
  "Tree",
  "Shrub",
  "Wildflower/Ornamental",
  "Grass",
] as const;

export type PlantCategory = (typeof CATEGORIES)[number];

export const LIFE_HABITS = ["perennial", "annual", "evergreen", "deciduous"] as const;

export type LifeHabit = (typeof LIFE_HABITS)[number];

export type CautionLevel = "danger" | "caution";

export type PlantLocation = {
  /** Published spot id. Photo links use this. Pending spots never get this far. */
  id?: string;
  latitude: number;
  longitude: number;
  note?: string;
  recordedOn?: string;
  pathName?: string;
  pathNameNote?: string;
  /** True when this spot is in a private yard. Missing means false. */
  privateYard?: boolean;
  /** Missing on the bundled catalog. Any other value except approved stays off the map. */
  status?: string;
};

export type PlantPhoto = {
  file: string;
  caption: string;
  /** Staging photo in the public plant-photos bucket. Absent on the bundled catalog. */
  remoteUri?: string;
  /** Spot this photo belongs to. Missing means it is a plant-level photo. */
  locationId?: string;
  /** Hero is sort order 1. */
  sortOrder?: number;
};

export type LookCloser = {
  months: number[];
  prompt: string;
};

export type PlantSource = {
  title: string;
  url: string;
};

export type SectionGroup =
  | "description"
  | "life"
  | "uses"
  | "history"
  | "wildlife"
  | "more";

export type PlantSection = {
  id: string;
  title: string;
  body: string;
  group: SectionGroup;
};

export type PlantCaution = {
  level: CautionLevel;
  summary: string;
};

export type PlantView = {
  id: string;
  commonName: string;
  otherNames: string[];
  scientificName?: string;
  family?: string;
  category?: string;
  habits: LifeHabit[];
  lifeCycle?: string;
  native: boolean;
  nativeLabel: "Native" | "Planted";
  nativeStatus?: string;
  confidence?: string;
  summary?: string;
  dailyFacts: string[];
  description?: string;
  bloomSeason?: string;
  funFacts: string[];
  wildlife?: string;
  edible: boolean;
  attractsWildlife: boolean;
  caution?: PlantCaution;
  lookCloser: LookCloser[];
  photos: PlantPhoto[];
  locations: PlantLocation[];
  sections: PlantSection[];
  sources: PlantSource[];
};
