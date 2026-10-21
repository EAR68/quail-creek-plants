import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { privateYardChipBox, privateYardChipType } from "@/components/privateYardChip";

describe("private yard card chip", () => {
  it("matches the mockup chip under the plant name", () => {
    expect(privateYardChipBox).toEqual({
      backgroundColor: "#EADBC2",
      borderColor: "#A3402A",
      borderWidth: 2,
      borderRadius: 24,
      minHeight: 48,
      paddingVertical: 6,
      paddingHorizontal: 14,
      marginVertical: 8,
    });
    expect(privateYardChipType(1)).toEqual({ fontSize: 16, lineHeight: 21, fontWeight: "600" });
    expect(privateYardChipType(2)).toEqual({ fontSize: 32, lineHeight: 42, fontWeight: "600" });

    const chip = readFileSync("src/components/PrivateYardChip.tsx", "utf8");
    expect(chip).toContain("PRIVATE_YARD_LABEL");
    expect(chip).not.toContain("numberOfLines");

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(map).toContain("<PrivateYardChip />");
    expect(detail).toContain("<PrivateYardChip />");
    expect(map).not.toContain("{PRIVATE_YARD_LABEL}");
    expect(detail).not.toContain("{PRIVATE_YARD_LABEL}");
  });
});
