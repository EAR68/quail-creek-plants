import { describe, expect, it } from "vitest";

import { cleanText } from "@/data/text";

describe("catalog text", () => {
  it("P2-06 replaces only the coral-red hyphen with a non-breaking hyphen", () => {
    expect(cleanText("tall stalks of coral-red flowers")).toBe("tall stalks of coral\u2011red flowers");
    expect(cleanText("Coral-red and coral-red.")).toBe("Coral\u2011red and coral\u2011red.");
    expect(cleanText("March-July, 2024-01-02, blue-green")).toBe("March-July, 2024-01-02, blue-green");
  });

  it("keeps long-lived on one line with a non-breaking hyphen", () => {
    expect(cleanText("a tough, long-lived clump")).toBe("a tough, long\u2011lived clump");
    expect(cleanText("Long-lived and long-lived.")).toBe("Long\u2011lived and long\u2011lived.");
    expect(cleanText("blue-green leaves")).toBe("blue-green leaves");
  });
});
