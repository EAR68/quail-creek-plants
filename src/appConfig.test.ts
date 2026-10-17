import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("app config", () => {
  it("locks the phone build to portrait", () => {
    const app = JSON.parse(readFileSync(join(process.cwd(), "app.json"), "utf8")) as {
      expo: { orientation: string };
    };
    expect(app.expo.orientation).toBe("portrait");
  });
});
