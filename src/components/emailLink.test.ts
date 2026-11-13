import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { emailLinkLines, emailLinkText } from "@/components/emailLink";
import { measureText } from "@/components/measuredText";

const EMAIL = "quailcreekwonder@gmail.com";
const CONTENT_WIDTH = 1080 / (420 / 160) - 32;

describe("about contact email", () => {
  it("breaks after @ at font scale 2 instead of before .com", () => {
    const lines = emailLinkLines(EMAIL, CONTENT_WIDTH, 2);
    expect(lines).toEqual(["quailcreekwonder@", "gmail.com"]);
    expect(lines).not.toEqual(["quailcreekwonder@gmail", ".com"]);
    for (const line of lines) {
      expect(measureText(line, 18 * 2, "semibold")).toBeLessThanOrEqual(CONTENT_WIDTH);
    }
    const text = emailLinkText(EMAIL);
    expect(text.startsWith("quailcreekwonder@\u200b")).toBe(true);
    expect(text).toContain("gmail\u2060.\u2060com");
    expect(text.replace(/[\u200b\u2060]/g, "")).toBe(EMAIL);

    const about = readFileSync("src/app/about.tsx", "utf8");
    expect(about).toContain("emailLinkText(EMAIL)");
    expect(about).toContain('accessibilityRole="link"');
    expect(about).toContain("mailto:${EMAIL}");
  });
});