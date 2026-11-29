import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { EMAIL_INSET, emailLinkLines, emailLinkText } from "@/components/emailLink";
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
    expect(text).toBe("quailcreekwonder@\u200bgmail.com");
    expect(text.includes("\u2060")).toBe(false);

    const about = readFileSync("src/app/about.tsx", "utf8");
    expect(about).toContain("{emailLinkText(EMAIL)}");
    expect(about).toContain("accessibilityLabel={EMAIL}");
    expect(about).toContain("mailto:${EMAIL}");
    expect(about.includes("mailto:${emailLinkText")).toBe(false);
    expect(about.includes("accessibilityLabel={emailLinkText")).toBe(false);
    expect(about.includes("\\u200b")).toBe(false);
    expect(about).toContain("EMAIL_INSET");
    expect(EMAIL_INSET).toBeGreaterThanOrEqual(12);
    const signIn = readFileSync("src/app/team-sign-in.tsx", "utf8");
    expect(signIn).toContain("paddingLeft: EMAIL_INSET");
  });
});