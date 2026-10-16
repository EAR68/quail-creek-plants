export type LatLon = {
  latitude: number;
  longitude: number;
};

export function distanceMeters(from: LatLon, to: LatLon): number {
  const earth = 6_371_000;
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(to.latitude - from.latitude);
  const dLon = radians(to.longitude - from.longitude);
  const lat1 = radians(from.latitude);
  const lat2 = radians(to.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earth * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function closestMeters(from: LatLon, points: readonly LatLon[]): number | undefined {
  if (points.length === 0) return undefined;
  return Math.min(...points.map((point) => distanceMeters(from, point)));
}

/** Short distance for a list row, such as "120 ft away" or "0.1 mi away". */
export function distanceLabel(meters: number): string {
  const feet = meters * 3.28084;
  if (feet < 1000) {
    const rounded = Math.max(10, Math.round(feet / 10) * 10);
    return `${rounded.toLocaleString("en-US")} ft away`;
  }
  const miles = meters / 1609.344;
  if (miles < 10) {
    const tenths = Math.round(miles * 10) / 10;
    return `${tenths.toFixed(1)} mi away`;
  }
  return `${Math.round(miles)} mi away`;
}
