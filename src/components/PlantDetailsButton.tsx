import { AppButton } from "@/components/ui";
import { openPlantDetails } from "@/components/plantDetails";

export function PlantDetailsButton({ id, name }: { id: string; name: string }) {
  return (
    <AppButton
      label="More details ›"
      accessibilityLabel={`More details about ${name}`}
      onPress={() => openPlantDetails(id)}
    />
  );
}
