import type { PlantView } from "@/data/types";
import { bundledCatalog } from "@/services/catalogSource";

export type DailyFact = {
  plantId: string;
  commonName: string;
  text: string;
  fromSummary: boolean;
};

/** Facts in a stable order. Plants with no daily_facts use the first summary sentence. */
export function dailyFactEntries(plants: readonly PlantView[]): DailyFact[] {
  const entries: DailyFact[] = [];
  const ordered = [...plants].sort((a, b) => a.id.localeCompare(b.id, "en"));
  for (const plant of ordered) {
    if (plant.dailyFacts.length > 0) {
      for (const text of plant.dailyFacts) {
        entries.push({
          plantId: plant.id,
          commonName: plant.commonName,
          text,
          fromSummary: false,
        });
      }
      continue;
    }
    const sentence = firstSentence(plant.summary);
    if (!sentence) continue;
    entries.push({
      plantId: plant.id,
      commonName: plant.commonName,
      text: sentence,
      fromSummary: true,
    });
  }
  return entries;
}

export function firstSentence(summary: string | undefined): string | undefined {
  if (!summary) return undefined;
  const match = summary.match(/^[\s\S]*?[.!?](?:\s|$)/);
  const sentence = (match ? match[0] : summary).trim();
  return sentence || undefined;
}

/** America/Phoenix is UTC−7 all year. The fact day follows that clock, not the device zone. */
export const FACT_TIME_ZONE = "America/Phoenix";
const PHOENIX_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Calendar day in America/Phoenix. A UTC emulator still uses Quail Creek's day. */
export function factDayKey(date: Date): string {
  const phoenix = new Date(date.getTime() - PHOENIX_OFFSET_MS);
  const month = String(phoenix.getUTCMonth() + 1).padStart(2, "0");
  const day = String(phoenix.getUTCDate()).padStart(2, "0");
  return `${phoenix.getUTCFullYear()}-${month}-${day}`;
}

/** Same local calendar day always picks the same fact. Offset walks to another one. */
export function dailyFactIndex(count: number, date: Date, offset = 0): number {
  if (count <= 0) return 0;
  const [year, month, day] = factDayKey(date).split("-").map(Number);
  const utc = Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1);
  const start = Date.UTC(2024, 0, 1);
  const days = Math.round((utc - start) / 86_400_000);
  const base = ((days % count) + count) % count;
  const step = ((offset % count) + count) % count;
  return (base + step) % count;
}

let stableRoster: readonly PlantView[] | undefined;

/** The shipped fact list. A staging catalog must not change which fact the day key picks. */
export function stableFactRoster(): readonly PlantView[] {
  stableRoster ??= bundledCatalog.listPlants();
  return stableRoster;
}

export function stableFactOfTheDay(date: Date, offset = 0): DailyFact | undefined {
  return factOfTheDay(stableFactRoster(), date, offset);
}

export function factOfTheDay(
  plants: readonly PlantView[],
  date: Date,
  offset = 0,
): DailyFact | undefined {
  const entries = dailyFactEntries(plants);
  if (entries.length === 0) return undefined;
  return entries[dailyFactIndex(entries.length, date, offset)];
}

/** The next tap shows a different fact until the list has only one. */
export function nextFactOffset(offset: number, count: number): number {
  if (count <= 1) return offset;
  return offset + 1;
}
