const NBSP = "\u00A0";

export function plantHeaderChrome(scrolled: boolean): { backMinHeight: number; nameScale: number; shadow: boolean } {
  return {
    backMinHeight: 56,
    nameScale: scrolled ? 0.92 : 1,
    shadow: scrolled,
  };
}

/** "N spots · M photos", with each count kept as one unbreakable phrase. */
export function photosBySpotLine(spotCount: number, photoCount: number): { text: string; accessibilityLabel: string } {
  const spotWord = spotCount === 1 ? "spot" : "spots";
  const photoWord = photoCount === 1 ? "photo" : "photos";
  return {
    text: `${spotCount}${NBSP}${spotWord} · ${photoCount}${NBSP}${photoWord}`,
    accessibilityLabel: `${spotCount} ${spotWord}, ${photoCount} ${photoWord}`,
  };
}

export function spotPlaceHeading(spot: { number: number; place: string }): string {
  const place = spot.place.trim();
  if (!place || place === `Spot ${spot.number}`) return `Spot ${spot.number}`;
  return `Spot ${spot.number} · ${place}`;
}

export function bestPlantPhoto<T extends { file: string; sortOrder?: number }>(photos: readonly T[]): T | null {
  if (photos.length === 0) return null;
  return [...photos].sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.file.localeCompare(b.file))[0] ?? null;
}

/** Two thumbs after the hero, plus how many photos remain. The hero is never one of the thumbs. */
export function spotPreviewTiles<T extends { file: string }>(
  photos: readonly T[],
  heroFile: string | null,
): { thumbs: T[]; more: number; moreLabel: string | null } {
  const rest = photos.filter((photo) => photo.file !== heroFile);
  const thumbs = rest.slice(0, 2);
  const more = Math.max(0, rest.length - thumbs.length);
  return { thumbs, more, moreLabel: more > 0 ? `+ ${more} more` : null };
}
