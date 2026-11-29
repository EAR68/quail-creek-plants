import type { LookCloser, PlantView } from "@/data/types";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function monthName(month: number): string | undefined {
  return MONTH_NAMES[month - 1];
}

/** Prompts whose months include the current month. Empty means hide the block. */
export function lookCloserForMonth(
  entries: readonly LookCloser[],
  month: number,
): LookCloser[] {
  if (month < 1 || month > 12) return [];
  return entries.filter((entry) => entry.months.includes(month) && entry.prompt.trim());
}

export function firstLookCloser(
  plants: readonly PlantView[],
  month: number,
): { plant: PlantView; prompt: string } | undefined {
  for (const plant of plants) {
    const hit = lookCloserForMonth(plant.lookCloser, month)[0];
    if (hit) return { plant, prompt: hit.prompt };
  }
  return undefined;
}
