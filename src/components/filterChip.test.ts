import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { filterChipAccessibility } from "@/components/filterChip";

const require = createRequire(import.meta.url);
const createDOMProps = require("react-native-web/dist/cjs/modules/createDOMProps/index.js") as (
  elementType: string,
  props: Record<string, unknown>,
) => { role?: string; "aria-pressed"?: boolean };

describe("filter chips", () => {
  it("exposes selected as a button state that react-native-web paints", () => {
    for (const selected of [true, false]) {
      const props = filterChipAccessibility(selected);
      expect(props.accessibilityRole).toBe("button");
      expect(props.accessibilityState).toEqual({ selected });
      const dom = createDOMProps("div", props);
      expect(dom.role).toBe("button");
      expect(dom["aria-pressed"]).toBe(selected);
    }
  });

  it("wires that state onto the filter chip", () => {
    const source = readFileSync(path.join(__dirname, "PlantFilters.tsx"), "utf8");
    expect(source).toContain("filterChipAccessibility");
    expect(source).toContain("accessibilityState={a11y.accessibilityState}");
    expect(source).toContain('aria-pressed={a11y["aria-pressed"]}');
  });
});
