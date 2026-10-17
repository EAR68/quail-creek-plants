import { BrowseScreen } from "@/components/BrowseScreen";
import { loadSearchExamples } from "@/data/searchExamples";
import { bundledCatalog } from "@/services/catalogSource";

export default function BrowseRoute() {
  return <BrowseScreen plants={bundledCatalog.listPlants()} examples={loadSearchExamples()} />;
}
