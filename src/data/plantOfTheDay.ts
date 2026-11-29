import type { PlantView } from "@/data/types";

/**
 * Same plant for everyone on the same calendar day.
 * The choice only depends on the date and the plant ids.
 */
export function plantOfTheDay(plants: readonly PlantView[], date: Date): PlantView | undefined {
  if (plants.length === 0) return undefined;
  const sorted = [...plants].sort((a, b) => a.id.localeCompare(b.id));
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const start = Date.UTC(2024, 0, 1);
  const days = Math.round((day - start) / 86_400_000);
  const index = ((days % sorted.length) + sorted.length) % sorted.length;
  return sorted[index];
}
