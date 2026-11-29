import { beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "expo-router";

import { PlantDetailsButton } from "@/components/PlantDetailsButton";
import { pinCardLayer } from "@/components/plantDetails";

vi.mock("expo-router", () => ({
  router: {
    push: vi.fn(),
    back: vi.fn(),
  },
}));

vi.mock("react-native", () => ({
  Pressable: () => null,
  Text: () => null,
  View: () => null,
  StyleSheet: {
    create: (styles: Record<string, unknown>) => styles,
  },
}));

describe("plant card details", () => {
  beforeEach(() => {
    vi.mocked(router.push).mockClear();
  });

  it("opens /plant/<id> when More details is pressed", () => {
    const card = PlantDetailsButton({ id: "red-yucca", name: "Red Yucca" });
    const Button = card.type as (props: { id: string; name: string }) => { props: { onPress?: () => void } };
    const button = Button(card.props);
    button.props.onPress?.();
    expect(router.push).toHaveBeenCalledWith("/plant/red-yucca");
  });

  it("stacks the card above the map WebView", () => {
    expect(pinCardLayer.zIndex).toBeGreaterThan(0);
    expect(pinCardLayer.elevation).toBeGreaterThan(3);
  });
});
