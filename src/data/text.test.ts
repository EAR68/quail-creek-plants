import { describe, expect, it } from "vitest";

import { cleanText } from "@/data/text";

describe("catalog text", () => {
  it("P2-06 replaces only the coral-red hyphen with a non-breaking hyphen", () => {
    expect(cleanText("tall stalks of coral-red flowers")).toBe("tall stalks of coral\u2011red flowers");
    expect(cleanText("Coral-red and coral-red.")).toBe("Coral\u2011red and coral\u2011red.");
    expect(cleanText("March-July, 2024-01-02, blue-green")).toBe("March-July, 2024-01-02, blue-green");
  });
});
