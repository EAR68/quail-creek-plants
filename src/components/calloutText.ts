/** Drop a repeated callout heading from the sentence shown under that heading. */
const CALLOUT_PREFIX = /^(?:danger|caution|look closer):\s*/i;

export function calloutBody(text: string): string {
  return text.replace(CALLOUT_PREFIX, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The plant page already shows the name as the title. Favorites still needs it. */
export function lookCloserBody(
  name: string,
  prompt: string,
  options: { onPlantPage: boolean },
): string {
  const sentence = calloutBody(prompt).trim();
  const plantName = name.trim();
  const stripped = plantName
    ? sentence.replace(new RegExp(`^${escapeRegExp(plantName)}\\.?\\s+`, "i"), "")
    : sentence;
  if (options.onPlantPage || !plantName) return stripped;
  return stripped === sentence ? `${plantName}. ${sentence}` : sentence;
}
