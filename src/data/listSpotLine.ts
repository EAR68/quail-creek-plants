const NBSP = "\u00A0";

/** "4 spots", "1 spot", or nothing when the plant has no logged spot. */
export function spotCountPhrase(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 spot" : `${count} spots`;
}

function glue(text: string): string {
  return text.replace(/ /g, NBSP);
}

/** Spoken distance, so "0.3 mi away" is "0.3 miles away". */
export function distanceSpoken(label: string): string {
  return label.replace(/ mi away$/, " miles away").replace(/ ft away$/, " feet away");
}

/**
 * Distance line for a list row. The middle dot can wrap; each side stays one word.
 * Spaces inside "0.3 mi away" and "4 spots" are non-breaking.
 */
export function listSpotLine(
  distance: string | undefined,
  spotCount: number,
): { text: string | null; accessibilityLabel: string | null } {
  const count = spotCountPhrase(spotCount);
  if (!distance && !count) return { text: null, accessibilityLabel: null };
  if (distance && count) {
    return {
      text: `${glue(distance)} · ${glue(count)}`,
      accessibilityLabel: `${distanceSpoken(distance)}, ${count}`,
    };
  }
  if (distance) return { text: glue(distance), accessibilityLabel: distanceSpoken(distance) };
  return { text: glue(count ?? ""), accessibilityLabel: count };
}
