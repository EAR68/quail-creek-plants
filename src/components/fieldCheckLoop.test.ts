import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("VC50-02: the map screen does not feed Field check a new callback every render", () => {
  const screen = readFileSync("src/app/(tabs)/map.tsx", "utf8");

  it("passes a stable onCheckedToday that keeps the same set when the ids are the same", () => {
    expect(screen).toContain("onCheckedToday={onCheckedToday}");
    const at = screen.indexOf("const onCheckedToday = useCallback(");
    expect(at).toBeGreaterThan(0);
    expect(screen.slice(at, at + 600)).toContain("return current");
  });
});
