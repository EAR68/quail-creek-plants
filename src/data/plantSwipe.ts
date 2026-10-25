export type PlantTrailSource = "list" | "map" | "favorites";
export type PlantSwipeMove = "next" | "previous" | "none";

export type PlantSession = {
  ids: readonly string[];
  source: PlantTrailSource;
};

let session: PlantSession | null = null;
let returnPlantId: string | null = null;

/** The order the user opened, copied so a later GPS sort cannot change it. */
export function beginPlantSession(ids: readonly string[], source: PlantTrailSource): PlantSession {
  session = { ids: ids.slice(), source };
  return session;
}

export function readPlantSession(): PlantSession | null {
  if (!session) return null;
  return { ids: session.ids.slice(), source: session.source };
}

export function rememberReturnPlant(id: string): void {
  returnPlantId = id;
}

export function takeReturnPlant(): string | null {
  const id = returnPlantId;
  returnPlantId = null;
  return id;
}

export function plantSwipeEnabled(count: number): boolean {
  return count > 1;
}

export function plantSwipeTarget(
  index: number,
  count: number,
  move: PlantSwipeMove,
): { index: number; edge: "first" | "last" | null } {
  if (move === "none" || !(count > 1)) return { index, edge: null };
  if (move === "previous" && index <= 0) return { index: 0, edge: "first" };
  if (move === "next" && index >= count - 1) return { index: count - 1, edge: "last" };
  return { index: index + (move === "next" ? 1 : -1), edge: null };
}

/** Spoken on the disabled end button. The list does not print this on screen. */
export function plantEdgeHint(edge: "first" | "last"): string {
  return edge === "first" ? "This is the first plant in the list" : "This is the last plant in the list";
}

export function plantPlaceLabel(index: number, count: number): string {
  const place = Math.min(Math.max(count, 1), Math.max(1, index + 1));
  return `${place} of ${count}`;
}

/** A non-breaking space keeps the arrow on the same line as its word. */
export function plantButtonLabel(direction: "previous" | "next"): string {
  return direction === "previous" ? "‹\u00A0Previous plant" : "Next plant\u00A0›";
}

/** The neighbor's name stays in the accessibility name, not on the button face. */
export function plantButtonAccessLabel(direction: "previous" | "next", name: string | null): string {
  const action = direction === "previous" ? "Previous plant" : "Next plant";
  return name ? `${action}, ${name}` : action;
}

/** At 1.5x the place sits on its own line and the two buttons split the row. */
export function plantFooterLayout(fontScale = 1): { counterAbove: boolean } {
  const scale = Math.max(0.1, Number(fontScale) || 1);
  return { counterAbove: scale >= 1.5 };
}

export function plantChangeAnnouncement(name: string, index: number, count: number): string {
  return `${name}, ${plantPlaceLabel(index, count)}`;
}

export function plantReturnOffset(listTop: number, rowY: number | undefined): number | null {
  if (typeof rowY !== "number") return null;
  return Math.max(0, listTop + rowY - 8);
}

/** A return that arrives before the row is measured stays queued. A later empty read does not clear it. */
export function queuePlantReturn(queued: string | null, id: string | null): string | null {
  return id ?? queued;
}

/** Scroll only once the ended plant's row has a y. Until then the same plant stays queued. */
export function plantReturnScroll(
  id: string | null,
  listTop: number,
  rows: Readonly<Record<string, number | undefined>>,
): { id: string | null; y: number | null } {
  if (!id) return { id: null, y: null };
  const y = plantReturnOffset(listTop, rows[id]);
  if (y === null) return { id, y: null };
  return { id: null, y };
}
