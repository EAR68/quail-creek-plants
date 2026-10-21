import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { appVersionLabel } from "@/components/appVersion";

describe("about version", () => {
  it("R4-03 shows the version name and the build number", () => {
    expect(appVersionLabel("1.0.1", 4)).toBe("Version 1.0.1 (4)");
    const about = readFileSync("src/app/about.tsx", "utf8");
    expect(about).toContain("appVersionLabel");
    expect(about).not.toContain("Version 1.0\n");
  });
});
