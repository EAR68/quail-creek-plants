export type PlantImageChoice = "remote" | "bundled" | "missing";

/** Remote staging photo first, then a picture already in the app. */
export function choosePlantImage(input: {
  remoteUri?: string;
  remoteFailed: boolean;
  bundled: boolean;
}): PlantImageChoice {
  if (input.remoteUri && !input.remoteFailed) return "remote";
  if (input.bundled) return "bundled";
  return "missing";
}
