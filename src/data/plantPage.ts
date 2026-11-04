const NBSP = "\u00A0";

export const SPOT_PIN_MIN_DP = 32;
/** Names may use the full system size up to this multiplier. */
export const NAME_FONT_SCALE_CAP = 2;

export function plantHeaderChrome(scrolled: boolean): { backMinHeight: number; nameScale: number; shadow: boolean } {
  return {
    backMinHeight: 56,
    nameScale: scrolled ? 0.92 : 1,
    shadow: scrolled,
  };
}

/** Pin diameter in dp. It grows with the font scale and never drops below 32. */
export function spotPinDiameter(fontScale: number): number {
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  return Math.max(SPOT_PIN_MIN_DP, Math.round(SPOT_PIN_MIN_DP * scale));
}

/** Header name size. The compact scale is applied on top of the system font scale. */
export function scaledNameSize(base: number, nameScale: number, fontScale: number): number {
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? Math.min(fontScale, NAME_FONT_SCALE_CAP) : 1;
  return base * nameScale * scale;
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

export type PlantSpotGroup<T> = {
  id: string;
  /** Null for photos that are not tied to a numbered spot. */
  number: number | null;
  heading: string;
  /** Every photo in this group except the page hero. */
  photos: T[];
  thumbs: T[];
  moreLabel: string | null;
  /** The spot's only photo is the page hero, so the group shows that picture as See photo. */
  seePhoto: T | null;
};

/**
 * One group per numbered spot, in that order. The count line uses this same list.
 * A spot whose only photo is the hero is not dropped.
 */
export function plantSpotPhotoGroups<T extends { file: string; locationId?: string | null; sortOrder?: number }>(
  spots: readonly { id: string; number: number; place: string }[],
  photos: readonly T[],
): { line: { text: string; accessibilityLabel: string }; groups: PlantSpotGroup<T>[] } {
  const hero = bestPlantPhoto(photos);
  const heroFile = hero?.file ?? null;
  const spotIds = new Set(spots.map((spot) => spot.id));
  const groups: PlantSpotGroup<T>[] = spots.map((spot) => {
    const mine = photos.filter((photo) => photo.locationId === spot.id);
    const tiles = spotPreviewTiles(mine, heroFile);
    const onlyHero = mine.length > 0 && tiles.thumbs.length === 0 && tiles.more === 0;
    return {
      id: spot.id,
      number: spot.number,
      heading: spotPlaceHeading(spot),
      photos: mine.filter((photo) => photo.file !== heroFile),
      thumbs: tiles.thumbs,
      moreLabel: tiles.moreLabel,
      seePhoto: onlyHero ? (mine.find((photo) => photo.file === heroFile) ?? mine[0] ?? null) : null,
    };
  });
  const loose = photos.filter((photo) => !photo.locationId || !spotIds.has(photo.locationId));
  const looseTiles = spotPreviewTiles(loose, heroFile);
  if (looseTiles.thumbs.length > 0 || looseTiles.more > 0) {
    groups.push({
      id: "other",
      number: null,
      heading: "Other photos",
      photos: loose.filter((photo) => photo.file !== heroFile),
      thumbs: looseTiles.thumbs,
      moreLabel: looseTiles.moreLabel,
      seePhoto: null,
    });
  }
  return { line: photosBySpotLine(spots.length, photos.length), groups };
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
