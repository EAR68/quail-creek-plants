/** Drop a repeated callout heading from the sentence shown under that heading. */
const CALLOUT_PREFIX = /^(?:danger|caution|look closer):\s*/i;

export function calloutBody(text: string): string {
  return text.replace(CALLOUT_PREFIX, "");
}
