import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

function filesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found;
}

describe("expo router app directory", () => {
  it("contains no test or spec files for Metro to bundle", () => {
    const hits = filesUnder("src/app").filter((path) => /\.(test|spec)\./.test(path));
    expect(hits).toEqual([]);
  });
});
