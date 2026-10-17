import type { PlantView, SearchTag } from "@/data/types";

/**
 * Stand-in tags for review. The curator has not added search_tags to
 * catalog/plants.json, so screenshots and tests use this copy.
 */
export const SEARCH_PREVIEW_EXAMPLES = ["purple", "hummingbirds", "thorns", "butterflies"];

const PREVIEW_TAGS: Record<string, SearchTag[]> = {
  lantana: [{ label: "purple flowers", kind: "are", terms: ["purple", "violet", "lavender"] }],
  ocotillo: [{ label: "hummingbirds", kind: "attract", terms: ["hummingbird"] }],
  "sacred-datura": [{ label: "butterflies", kind: "attract", terms: ["butterfly"] }],
};

export function withPreviewTags(plants: readonly PlantView[]): PlantView[] {
  return plants.map((plant) => {
    const searchTags = PREVIEW_TAGS[plant.id];
    return searchTags ? { ...plant, searchTags } : plant;
  });
}
