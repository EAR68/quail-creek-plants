import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("offline card accessibility", () => {
  it("keeps Try again focusable and makes the scrolled message reachable", () => {
    const card = readFileSync(join(process.cwd(), "src/components/OfflineMapCard.tsx"), "utf8");
    const button = readFileSync(join(process.cwd(), "src/components/ui.tsx"), "utf8");
    expect(card).toContain("busy={tryBusy}");
    expect(card).not.toContain("disabled={tryDisabled}");
    expect(card).not.toContain("disabled={tryBusy}");
    expect(card).toContain("persistentScrollbar={scroll}");
    expect(card).toContain("flashScrollIndicators");
    expect(card).toContain("tabIndex={scroll ? 0 : undefined}");
    expect(button).toContain("aria-busy={busy || undefined}");
    expect(button).toContain("busy");
  });
});