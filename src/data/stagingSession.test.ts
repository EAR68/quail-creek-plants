import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  openStagingSession,
  stagingResultIsCurrent,
  stagingSessionResolved,
  stagingSessionTimedOut,
} from "@/data/catalogPublish";

describe("staging load after the fallback", () => {
  it("keeps the in-flight attempt current when the wait ends", () => {
    const session = openStagingSession(0);
    const waiting = stagingSessionTimedOut(session);
    expect(waiting.attempt).toBe(session.attempt);
    expect(waiting.timedOut).toBe(true);
    expect(waiting.outcome).toBe("fallback");
    expect(stagingResultIsCurrent(waiting, session.attempt)).toBe(true);

    const arrived = stagingSessionResolved(waiting, true);
    expect(arrived.outcome).toBe("remote");
    expect(arrived.attempt).toBe(session.attempt);

    const replaced = openStagingSession(arrived.attempt);
    expect(stagingResultIsCurrent(replaced, session.attempt)).toBe(false);
    expect(stagingSessionResolved(waiting, false).outcome).toBe("fallback");
  });

  it("does not retire the fetch inside the catalog provider timeout", () => {
    const provider = readFileSync("src/state/CatalogProvider.tsx", "utf8");
    const timeout = provider.slice(provider.indexOf("setTimeout"), provider.indexOf("void load"));
    expect(timeout).toContain("stagingSessionTimedOut");
    expect(timeout).toContain("warnStagingFailure");
    expect(timeout).not.toContain("id + 1");
    expect(provider).toContain("stagingResultIsCurrent");
  });
});
