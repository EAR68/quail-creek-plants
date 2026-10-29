import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

describe("device location module", () => {
  it("imports the Expo coroutine builder so the release Kotlin compile can see it", () => {
    const source = readFileSync(
      "modules/qc-location/android/src/main/java/expo/modules/qclocation/QcLocationModule.kt",
      "utf8",
    );
    const gradle = readFileSync("modules/qc-location/android/build.gradle", "utf8");
    expect(source).toContain("import expo.modules.kotlin.functions.Coroutine");
    expect(source).toContain('AsyncFunction("readDeviceFix") Coroutine');
    expect(gradle).toContain("kotlinx-coroutines-core");
  });
});
