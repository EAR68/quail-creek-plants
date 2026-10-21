import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PRIVATE_YARD_LABEL,
  YARD_EXACT_SPOT_HEADING,
  YARD_EXACT_SPOT_PARAGRAPHS,
} from "./yardExactSpotCopy";

describe("yard exact spot copy", () => {
  it("keeps the warning in one place for a later add-plant screen", () => {
    expect(YARD_EXACT_SPOT_HEADING).toBe("This shares the exact spot");
    expect(YARD_EXACT_SPOT_PARAGRAPHS).toEqual([
      "Everyone using Quail Creek Wonder will see exactly where this plant is, and that it's in a private yard.",
      "Only continue if it's your yard, or the owner said it's okay.",
    ]);
    expect(PRIVATE_YARD_LABEL).toBe("🏡 Private yard · Please view from the path");

    const readme = readFileSync("supabase/README.md", "utf8");
    expect(readme).toContain(YARD_EXACT_SPOT_HEADING);
    for (const paragraph of YARD_EXACT_SPOT_PARAGRAPHS) {
      expect(readme).toContain(paragraph);
    }
    expect(readme).toContain(PRIVATE_YARD_LABEL);
    expect(readme).toMatch(/owner_ok_at/);
    expect(readme).toMatch(/owner_ok_by/);
  });
});
