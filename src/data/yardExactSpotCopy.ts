/** Copy for a later screen that adds a plant in a private yard. */
export const YARD_EXACT_SPOT_HEADING = "This shares the exact spot";

export const YARD_EXACT_SPOT_PARAGRAPHS = [
  "Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.",
  "Only continue if it's your yard, or the owner said it's okay.",
] as const;

export const YARD_EXACT_SPOT_BODY = YARD_EXACT_SPOT_PARAGRAPHS.join("\n\n");

export const PRIVATE_YARD_LABEL = "🏡 Private yard · Please view from the path";
/** Map card uses this when the full sentence will not fit above the buttons. */
export const PRIVATE_YARD_SHORT_LABEL = "🏡 Private yard";

/** The pin name keeps the plant name, and adds the yard label on its own line. */
export function privateYardPinName(name: string, privateYard: boolean | undefined): string {
  return privateYard ? `${name}\n${PRIVATE_YARD_LABEL}` : name;
}

export function plantShowsPrivateYard(locations: readonly { privateYard?: boolean }[]): boolean {
  return locations.some((spot) => spot.privateYard === true);
}
