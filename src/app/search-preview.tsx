import { useLocalSearchParams } from "expo-router";

import { BrowseScreen } from "@/components/BrowseScreen";
import { plants } from "@/data/catalog";
import { SEARCH_PREVIEW_EXAMPLES, withPreviewTags } from "@/data/searchFixture";

/**
 * Review route for curated tag search. It is not linked from the tabs.
 * The tags here are a fixture. catalog/plants.json still has none.
 */
export default function SearchPreview() {
  const params = useLocalSearchParams<{ q?: string }>();
  const raw = params.q;
  const initialQuery = typeof raw === "string" ? raw : Array.isArray(raw) ? (raw[0] ?? "") : "";
  return (
    <BrowseScreen
      plants={withPreviewTags(plants)}
      examples={SEARCH_PREVIEW_EXAMPLES}
      initialQuery={initialQuery}
    />
  );
}
