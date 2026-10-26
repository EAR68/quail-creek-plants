import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("home list plant name", () => {
  it("wraps a long name on spaces and hyphens, not inside a word", () => {
    const row = readFileSync("src/components/PlantRow.tsx", "utf8");
    const titleAt = row.indexOf('kind="title3"');
    const title = row.slice(titleAt, row.indexOf("</AppText>", titleAt));
    expect(title).toContain("{plant.commonName}");
    expect(title).toContain("{...unbroken}");
    expect(row).toContain('textBreakStrategy: "simple"');
    expect(row).toContain('android_hyphenationFrequency: "none"');
    expect(row).toContain('hyphens: "none"');
    expect(title).not.toContain("numberOfLines");
  });
});
