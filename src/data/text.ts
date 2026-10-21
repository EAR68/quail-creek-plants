/**
 * Catalog text is hidden when it is empty or only a curator's
 * "No reliable source found." note. See catalog/README.md.
 */

const UNSOURCED =
  /\s*No reliable source found\.?(?:\s*\(on [^)]*\))?/gi;

export function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;

  let text = value.replace(UNSOURCED, " ");
  text = text.replace(/\s+/g, " ").trim();
  text = text.replace(/\s+([,.;:])/g, "$1");
  text = text.replace(/\s+\./g, ".");
  text = text.replace(/\.{2,}/g, ".");
  text = text.replace(/^[,;:\s]+|[,;:\s]+$/g, "").trim();

  if (/no reliable source found/i.test(text)) {
    text = text.replace(/no reliable source found\.?/gi, "").trim();
  }

  if (!text || /^unknown\.?$/i.test(text)) return undefined;
  // U+2011 does not wrap, so these words stay together at large text on WebKit.
  return text.replace(/\b(?:coral-red|long-lived)\b/gi, (word) => word.replace("-", "\u2011"));
}

export function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanText(item))
    .filter((item): item is string => Boolean(item));
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function shortScientificName(name: string): string {
  const cut = name.indexOf(" (");
  return (cut === -1 ? name : name.slice(0, cut)).trim();
}

export function formatCatalogDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return undefined;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return undefined;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}
