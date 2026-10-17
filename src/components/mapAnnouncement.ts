/** What the map tells a screen reader, since canvas pins are not focusable. */
export function mapAnnouncement(count: number, options?: { list?: boolean }): string {
  const total = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  const sentence = `Map of ${total} ${total === 1 ? "plant" : "plants"}.`;
  if (options?.list) return `${sentence} Use Show list to hear each plant.`;
  return sentence;
}

export function plantCount(ids: readonly string[]): number {
  return new Set(ids).size;
}
