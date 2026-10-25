import { AppButton } from "@/components/ui";
import { openPlantDetails, openPlantFromList } from "@/components/plantDetails";

export function PlantDetailsButton({
  id,
  name,
  ids,
}: {
  id: string;
  name: string;
  ids?: readonly string[];
}) {
  return (
    <AppButton
      label="More details ›"
      accessibilityLabel={`More details about ${name}`}
      onPress={() => {
        if (ids && ids.length > 0) openPlantFromList(id, ids, "map");
        else openPlantDetails(id);
      }}
    />
  );
}
