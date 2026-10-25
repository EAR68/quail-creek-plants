import { AppButton } from "@/components/ui";
import { openPlantDetails, openPlantFromList } from "@/components/plantDetails";

export function PlantDetailsButton({
  id,
  name,
  ids,
  spot,
}: {
  id: string;
  name: string;
  ids?: readonly string[];
  spot?: number | null;
}) {
  return (
    <AppButton
      label="More details ›"
      accessibilityLabel={`More details about ${name}`}
      onPress={() => {
        if (ids && ids.length > 0) openPlantFromList(id, ids, "map", spot);
        else openPlantDetails(id);
      }}
    />
  );
}
