import type { PlantView, SearchTag } from "@/data/types";

/**
 * Search common names, other names, and scientific names.
 * Parenthetical notes and quoted glosses are left out of the index.
 * A scientific name contributes its leading binomial or cultivar, plus any
 * other binomial and a subspecies, variety, or cultivar epithet.
 * Every query word must be a prefix of an index word.
 * Matching ignores case and accents. The catalog text is not changed.
 */

/** English words that show up in scientific-name notes and are not taxa. */
const PROSE = new Set([
  "a",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "formerly",
  "from",
  "garden",
  "hybrids",
  "in",
  "is",
  "it",
  "its",
  "lists",
  "name",
  "not",
  "of",
  "old",
  "on",
  "one",
  "or",
  "renamed",
  "state",
  "still",
  "syn",
  "the",
  "to",
  "under",
  "used",
  "widely",
  "with",
]);

const CULTIVAR = /\b([A-Z][a-z]{2,})\s+(?:x\s+)?['‘’"]([^'‘’"]+)['‘’"]/g;
const BINOMIAL =
  /\b([A-Z][a-z]{2,})\s+([a-z]{2,}(?:-[a-z]+)*)(?:\s+(?:subsp|ssp|var|cv|cultivar)\.?\s+([a-z]{2,}(?:-[a-z]+)*))?/g;

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/[^a-z0-9-]+/g, " ")
    .replace(/(^|\s)-+|-+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripParentheticals(value: string): string {
  let text = value;
  let previous = "";
  while (text !== previous) {
    previous = text;
    text = text.replace(/\([^()]*\)/g, " ");
  }
  return text;
}

/** Drop quoted glosses. An apostrophe inside a word, as in Lady's, stays. */
function stripQuotedGlosses(value: string): string {
  return value
    .replace(/["“”][^"“”]*["“”]/g, " ")
    .replace(/(^|\s)['‘’][^'‘’]*['‘’](?=\s|$)/g, " ");
}

function wordsFrom(value: string): string[] {
  const normalized = normalizeSearchText(value);
  if (!normalized) return [];
  return normalized.split(" ").filter((word) => word.length > 0);
}

function plainWords(value: string): string[] {
  return wordsFrom(stripQuotedGlosses(stripParentheticals(value)));
}

function addWords(words: Set<string>, value: string) {
  for (const word of wordsFrom(value)) words.add(word);
}

function eachMatch(pattern: RegExp, value: string, visit: (match: RegExpExecArray) => void) {
  pattern.lastIndex = 0;
  let match = pattern.exec(value);
  while (match) {
    visit(match);
    match = pattern.exec(value);
  }
}

function addTaxa(words: Set<string>, scientific: string) {
  eachMatch(CULTIVAR, scientific, (match) => {
    addWords(words, match[1] ?? "");
    addWords(words, match[2] ?? "");
  });
  eachMatch(BINOMIAL, scientific, (match) => {
    const genus = (match[1] ?? "").toLowerCase();
    const epithet = (match[2] ?? "").toLowerCase();
    if (PROSE.has(genus) || PROSE.has(epithet)) return;
    addWords(words, match[1] ?? "");
    addWords(words, match[2] ?? "");
    if (match[3]) addWords(words, match[3]);
  });
}

function indexWords(plant: PlantView): string[] {
  const words = new Set<string>();
  for (const word of plainWords(plant.commonName)) words.add(word);
  for (const name of plant.otherNames) {
    for (const word of plainWords(name)) words.add(word);
  }
  const scientific = plant.scientificName ?? "";
  if (scientific) {
    for (const word of plainWords(scientific)) words.add(word);
    addTaxa(words, scientific);
  }
  return [...words];
}

/**
 * A query word matches as a prefix.
 * A trailing s, es, or ies is also tried, but only as a whole name word:
 * "birds" can match "bird", and "butterflies" can match "butterfly".
 * "apps" must not match "apple".
 */
function queryStems(token: string): { stem: string; exact: boolean }[] {
  const stems = [{ stem: token, exact: false }];
  if (token.length > 5 && token.endsWith("ies")) stems.push({ stem: `${token.slice(0, -3)}y`, exact: true });
  if (token.length > 4 && token.endsWith("es")) stems.push({ stem: token.slice(0, -2), exact: true });
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) stems.push({ stem: token.slice(0, -1), exact: true });
  return stems.filter((item) => item.stem.length >= 2);
}

function stemMatches(stem: string, index: readonly string[], exact: boolean): boolean {
  return index.some((nameToken) => (exact ? nameToken === stem : nameToken.startsWith(stem)));
}

export function searchPlants(plants: readonly PlantView[], query: string): PlantView[] {
  const normalized = normalizeSearchText(query);
  if (normalized.length < 2) return [];
  const queryTokens = normalized.split(" ").filter(Boolean);
  if (queryTokens.length === 0) return [];
  return plants.filter((plant) => tokensMatch(queryTokens, indexWords(plant)));
}

export const PLANT_NAMES_HEADING = "Plant names";

export type TagMatch = {
  plant: PlantView;
  labels: string[];
};

export type GroupedSearch = {
  names: PlantView[];
  tags: TagMatch[];
  /** Null when nothing matched a tag. */
  tagHeading: string | null;
};

export function matchLine(labels: readonly string[]): string {
  return `Matches: ${labels.join(", ")}`;
}

export function noMatchCopy(query: string): string {
  return `No plants match \u201C${query.trim()}\u201D`;
}

/**
 * Names stay on the existing prefix index.
 * Tags match the same way, against that tag's label and terms only.
 * A plant already listed under names is left out of the tag group.
 */
export function groupPlantSearch(plants: readonly PlantView[], query: string): GroupedSearch {
  const trimmed = query.trim();
  const names = searchPlants(plants, trimmed);
  const normalized = normalizeSearchText(trimmed);
  if (normalized.length < 2) return { names, tags: [], tagHeading: null };
  const queryTokens = normalized.split(" ").filter(Boolean);
  const nameIds = new Set(names.map((plant) => plant.id));
  const tags: TagMatch[] = [];
  const kinds: SearchTag["kind"][] = [];
  for (const plant of plants) {
    if (nameIds.has(plant.id) || !plant.searchTags?.length) continue;
    const matched = plant.searchTags.filter((tag) => tokensMatch(queryTokens, tagWords(tag)));
    if (matched.length === 0) continue;
    tags.push({ plant, labels: matched.map((tag) => tag.label) });
    for (const tag of matched) kinds.push(tag.kind);
  }
  return { names, tags, tagHeading: tagGroupHeading(trimmed, kinds) };
}

function tokensMatch(queryTokens: readonly string[], index: readonly string[]): boolean {
  return queryTokens.every((queryToken) =>
    queryStems(queryToken).some((item) => stemMatches(item.stem, index, item.exact)),
  );
}

function tagWords(tag: SearchTag): string[] {
  const words = new Set<string>();
  for (const word of wordsFrom(tag.label)) words.add(word);
  for (const term of tag.terms) {
    for (const word of wordsFrom(term)) words.add(word);
  }
  return [...words];
}

function tagGroupHeading(query: string, kinds: readonly SearchTag["kind"][]): string | null {
  const trimmed = query.trim();
  if (!trimmed || kinds.length === 0) return null;
  if (kinds.every((kind) => kind === "attract")) return `Plants that attract ${trimmed}`;
  if (kinds.every((kind) => kind === "are")) return `Plants that are ${trimmed}`;
  return "Plants that match";
}
