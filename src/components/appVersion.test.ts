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

  it("P2-01 shows the APK version name from app.json", () => {
    const app = JSON.parse(readFileSync("app.json", "utf8")) as {
      expo: { version: string; android: { versionCode: number } };
    };
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
    const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as {
      version: string;
      packages: { "": { version: string } };
    };
    expect(app.expo.version).toBe("1.0.1");
    expect(app.expo.android.versionCode).toBe(21);
    expect(pkg.version).toBe(app.expo.version);
    expect(lock.version).toBe(app.expo.version);
    expect(lock.packages[""].version).toBe(app.expo.version);
    expect(appVersionLabel(app.expo.version, app.expo.android.versionCode)).toBe("Version 1.0.1 (21)");

    const about = readFileSync("src/app/about.tsx", "utf8");
    const versionModule = readFileSync("src/components/appVersion.ts", "utf8");
    expect(about).not.toContain("expo-constants");
    expect(about).not.toContain("expoConfig");
    expect(about).toContain("appVersionLabel(RELEASE_VERSION, RELEASE_BUILD)");
    expect(versionModule).toContain("app.json");
    expect(versionModule).toContain("RELEASE_VERSION");
    expect(versionModule).toContain("RELEASE_BUILD");
  });
});
