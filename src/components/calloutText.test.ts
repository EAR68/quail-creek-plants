import { describe, expect, it } from "vitest";

import { calloutBody, lookCloserBody } from "@/components/calloutText";

describe("callout body", () => {
  it("strips a leading DANGER, CAUTION, or LOOK CLOSER label and the space after it", () => {
    expect(calloutBody("DANGER: All parts are deadly poisonous.")).toBe("All parts are deadly poisonous.");
    expect(calloutBody("CAUTION: The milky sap can be toxic.")).toBe("The milky sap can be toxic.");
    expect(calloutBody("look closer: Find the woody seed capsules.")).toBe("Find the woody seed capsules.");
    expect(calloutBody("Danger: Wash your hands.")).toBe("Wash your hands.");
  });

  it("leaves sentences that do not repeat the callout label", () => {
    expect(calloutBody("Dangerous if eaten.")).toBe("Dangerous if eaten.");
    expect(calloutBody("Look for the orange trumpet flowers.")).toBe("Look for the orange trumpet flowers.");
  });
});

describe("look closer body", () => {
  const name = "Orange Jubilee (Orange Bells)";
  const prompt = "Look for the orange trumpet flowers.";

  it("strips a leading plant name on the plant's own page", () => {
    expect(lookCloserBody(name, `${name}. ${prompt}`, { onPlantPage: true })).toBe(prompt);
    expect(lookCloserBody(name, prompt, { onPlantPage: true })).toBe(prompt);
    expect(lookCloserBody(name, `look closer: ${name}. ${prompt}`, { onPlantPage: true })).toBe(prompt);
    expect(
      lookCloserBody(name, "Hunt for a few seed pods. Orange Jubilee sets very little fruit.", {
        onPlantPage: true,
      }),
    ).toBe("Hunt for a few seed pods. Orange Jubilee sets very little fruit.");
  });

  it("keeps the plant name when the card is shown out of context", () => {
    expect(lookCloserBody(name, prompt, { onPlantPage: false })).toBe(`${name}. ${prompt}`);
    expect(lookCloserBody(name, `${name}. ${prompt}`, { onPlantPage: false })).toBe(`${name}. ${prompt}`);
    expect(lookCloserBody(name, `LOOK CLOSER: ${prompt}`, { onPlantPage: false })).toBe(`${name}. ${prompt}`);
  });
});
