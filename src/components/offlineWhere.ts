/** See where, while the map has no connection. The pin card stays off the screen. */
export const OFFLINE_WHERE = "Map needs internet to show where this plant is";

export function offlineWhereState(input: { mapAvailable: boolean; plantName: string | null }): {
  showPlantCard: boolean;
  heading: string | null;
} {
  if (input.mapAvailable || !input.plantName) {
    return { showPlantCard: Boolean(input.mapAvailable && input.plantName), heading: null };
  }
  return { showPlantCard: false, heading: OFFLINE_WHERE };
}
