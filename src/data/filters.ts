import { CATEGORIES, LIFE_HABITS, type LifeHabit, type PlantView } from "@/data/types";

export type PlantTrait = "edible" | "wildlife";

export type PlantFilterState = {
  categories: string[];
  families: string[];
  habits: LifeHabit[];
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
  if (filters.traits.includes("edible") && !plant.edible) return false;
  if (filters.traits.includes("wildlife") && !plant.attractsWildlife) return false;
  return true;
}

/**
 * Perennial/annual is one choice. Evergreen/deciduous is another.
 * Picking both axes means the plant must match each axis.
 * Picking two choices on the same axis means either one is fine.
 */
export function habitsMatch(plantHabits: readonly LifeHabit[], selected: readonly LifeHabit[]): boolean {
  if (selected.length === 0) return true;
  const axes: readonly (readonly LifeHabit[])[] = [
    ["perennial", "annual"],
    ["evergreen", "deciduous"],
  ];
  for (const axis of axes) {
    const wanted = selected.filter((habit) => axis.includes(habit));
    if (wanted.length === 0) continue;
    if (!wanted.some((habit) => plantHabits.includes(habit))) return false;
  }
  return true;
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

export function habitOptions(plants: readonly PlantView[]): LifeHabit[] {
  const present = new Set<LifeHabit>();
  for (const plant of plants) {
    for (const habit of plant.habits) present.add(habit);
  }
  return LIFE_HABITS.filter((habit) => present.has(habit));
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

export function habitLabel(habit: LifeHabit): string {
  if (habit === "perennial") return "Perennial";
  if (habit === "annual") return "Annual";
  if (habit === "evergreen") return "Evergreen";
  return "Deciduous";
}

export function toggleValue<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}
