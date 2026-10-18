import type { PlantView } from "@/data/types";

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

/** Same local calendar day always picks the same fact. Offset walks to another one. */
export function dailyFactIndex(count: number, date: Date, offset = 0): number {
  if (count <= 0) return 0;
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const start = Date.UTC(2024, 0, 1);
  const days = Math.round((day - start) / 86_400_000);
  const base = ((days % count) + count) % count;
  const step = ((offset % count) + count) % count;
  return (base + step) % count;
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
