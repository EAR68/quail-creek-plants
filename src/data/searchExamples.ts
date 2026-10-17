import bundled from "../../catalog/search_examples.json";

/** Example chips for an empty search. The catalog file is empty until the curator fills it. */
export function loadSearchExamples(source: unknown = bundled): string[] {
  if (!Array.isArray(source)) return [];
  const labels: string[] = [];
  for (const item of source) {
    if (typeof item !== "string") continue;
    const label = item.trim();
    if (label) labels.push(label);
  }
  return labels;
}

/** Tapping an example chip puts that label in the search box. */
export function queryFromExampleChip(label: string): string {
  return label.trim();
}
