import { CATEGORIES, type LifeHabit, type PlantView } from "@/data/types";
import { colors } from "@/theme/theme";

export type PlantTrait = "edible" | "wildlife";

/** A plant with no tag on an axis matches this chip, not the other axis. */
export const LIFE_UNSPECIFIED = "life-unspecified";
export const LEAF_UNSPECIFIED = "leaf-unspecified";

export type FilterHabit = LifeHabit | typeof LIFE_UNSPECIFIED | typeof LEAF_UNSPECIFIED;

const CYCLE_AXIS: readonly FilterHabit[] = ["perennial", "annual", LIFE_UNSPECIFIED];
const LEAF_AXIS: readonly FilterHabit[] = ["evergreen", "deciduous", LEAF_UNSPECIFIED];

export type PlantFilterState = {
  categories: string[];
  families: string[];
  habits: FilterHabit[];
  traits: PlantTrait[];
};

export const emptyFilters = (): PlantFilterState => ({
  categories: [],
  families: [],
  habits: [],
  traits: [],
});

export function filtersAreActive(filters: PlantFilterState): boolean {
  return (
    filters.categories.length > 0 ||
    filters.families.length > 0 ||
    filters.habits.length > 0 ||
    filters.traits.length > 0
  );
}

export function applyFilters(
  plants: readonly PlantView[],
  filters: PlantFilterState,
): PlantView[] {
  return plants.filter((plant) => plantMatches(plant, filters));
}

export function plantMatches(plant: PlantView, filters: PlantFilterState): boolean {
  if (filters.categories.length > 0) {
    if (!plant.category || !filters.categories.includes(plant.category)) return false;
  }
  if (filters.families.length > 0) {
    if (!plant.family || !filters.families.includes(plant.family)) return false;
  }
  if (!habitsMatch(plant.habits, filters.habits)) return false;
  if (!traitsMatch(plant, filters.traits)) return false;
  return true;
}

/** Each selected trait is required. An empty list does not filter. */
export function traitsMatch(plant: PlantView, selected: readonly PlantTrait[]): boolean {
  if (selected.length === 0) return true;
  if (selected.includes("edible") && !plant.edible) return false;
  if (selected.includes("wildlife") && !plant.attractsWildlife) return false;
  return true;
}

/**
 * Life cycle and leaves are separate choices.
 * A plant missing tags on an axis matches "Not specified" for that axis only.
 * Picking every choice on an axis matches every plant on that axis.
 */
export function habitsMatch(plantHabits: readonly LifeHabit[], selected: readonly FilterHabit[]): boolean {
  if (selected.length === 0) return true;
  return axisMatches(plantHabits, selected, CYCLE_AXIS, LIFE_UNSPECIFIED) &&
    axisMatches(plantHabits, selected, LEAF_AXIS, LEAF_UNSPECIFIED);
}

function axisMatches(
  plantHabits: readonly LifeHabit[],
  selected: readonly FilterHabit[],
  axis: readonly FilterHabit[],
  unspecified: FilterHabit,
): boolean {
  const wanted = selected.filter((habit) => axis.includes(habit));
  if (wanted.length === 0) return true;
  const tagged = plantHabits.filter((habit) => axis.includes(habit));
  if (tagged.length === 0) return wanted.includes(unspecified);
  return tagged.some((habit) => wanted.includes(habit));
}

export function habitGroups(plants: readonly PlantView[]): { cycle: FilterHabit[]; foliage: FilterHabit[] } {
  const cycle: FilterHabit[] = [];
  if (plants.some((plant) => plant.habits.includes("perennial"))) cycle.push("perennial");
  if (plants.some((plant) => plant.habits.includes("annual"))) cycle.push("annual");
  if (plants.some((plant) => !plant.habits.some((habit) => habit === "perennial" || habit === "annual"))) {
    cycle.push(LIFE_UNSPECIFIED);
  }
  const foliage: FilterHabit[] = [];
  if (plants.some((plant) => plant.habits.includes("evergreen"))) foliage.push("evergreen");
  if (plants.some((plant) => plant.habits.includes("deciduous"))) foliage.push("deciduous");
  if (plants.some((plant) => !plant.habits.some((habit) => habit === "evergreen" || habit === "deciduous"))) {
    foliage.push(LEAF_UNSPECIFIED);
  }
  return { cycle, foliage };
}

export function categoryOptions(plants: readonly PlantView[]): string[] {
  const present = new Set<string>();
  const extras = new Set<string>();
  for (const plant of plants) {
    if (!plant.category) continue;
    present.add(plant.category);
    if (!CATEGORIES.includes(plant.category as (typeof CATEGORIES)[number])) extras.add(plant.category);
  }
  return [
    ...CATEGORIES.filter((category) => present.has(category)),
    ...[...extras].sort((a, b) => a.localeCompare(b, "en")),
  ];
}

/** Chips for traits that at least one plant has. Empty traits would filter to nothing. */
export function traitOptions(plants: readonly PlantView[]): PlantTrait[] {
  const traits: PlantTrait[] = [];
  if (plants.some((plant) => plant.edible)) traits.push("edible");
  if (plants.some((plant) => plant.attractsWildlife)) traits.push("wildlife");
  return traits;
}

export function familyOptions(plants: readonly PlantView[]): string[] {
  const families = new Set<string>();
  for (const plant of plants) {
    if (plant.family) families.add(plant.family);
  }
  return [...families].sort((a, b) =>
    familyChipLabel(a).localeCompare(familyChipLabel(b), "en"),
  );
}

export function habitOptions(plants: readonly PlantView[]): FilterHabit[] {
  const groups = habitGroups(plants);
  return [...groups.cycle, ...groups.foliage];
}

export function familyChipLabel(family: string): string {
  const match = /\(([^)]+)\)/.exec(family);
  if (!match?.[1]) return family;
  const inner = match[1].replace(/\s*family$/i, "").trim();
  if (!inner) return family;
  return inner.charAt(0).toUpperCase() + inner.slice(1);
}

export function categoryChipLabel(category: string): string {
  if (category === "Cactus/Succulent") return "Cacti & Succulents";
  if (category === "Tree") return "Trees";
  if (category === "Shrub") return "Shrubs";
  if (category === "Wildflower/Ornamental") return "Wildflowers";
  if (category === "Grass") return "Grasses";
  return category;
}

export function categoryGlyphFor(category: string): string {
  if (category === "Cactus/Succulent") return "🌵";
  if (category === "Tree") return "🌳";
  if (category === "Shrub") return "🌿";
  if (category === "Wildflower/Ornamental") return "🌼";
  if (category === "Grass") return "🌾";
  return "•";
}

export function habitLabel(habit: FilterHabit): string {
  if (habit === "perennial") return "Perennial";
  if (habit === "annual") return "Annual";
  if (habit === "evergreen") return "Evergreen";
  if (habit === "deciduous") return "Deciduous";
  return "Not specified";
}

/** Selected and resting chips keep the same border and weight, so the row does not jump. */
export function chipChrome(selected: boolean): {
  borderWidth: number;
  fontWeight: "700";
  prefix: "";
  backgroundColor: string;
  borderColor: string;
  color: string;
} {
  return {
    borderWidth: 2,
    fontWeight: "700",
    prefix: "",
    backgroundColor: selected ? colors.saguaro : colors.surface,
    borderColor: selected ? colors.saguaro : colors.border,
    color: selected ? colors.onColor : colors.ink,
  };
}

export function toggleValue<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
