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
    expect(app.expo.android.versionCode).toBe(37);
    expect(pkg.version).toBe(app.expo.version);
    expect(lock.version).toBe(app.expo.version);
    expect(lock.packages[""].version).toBe(app.expo.version);
    expect(appVersionLabel(app.expo.version, app.expo.android.versionCode)).toBe("Version 1.0.1 (37)");

    const about = readFileSync("src/app/about.tsx", "utf8");
    const versionModule = readFileSync("src/components/appVersion.ts", "utf8");
    expect(about).not.toContain("expo-constants");
    expect(about).not.toContain("expoConfig");
    expect(about).toContain("installedAppVersion");
    expect(about).toContain("nativeApplicationVersion");
    expect(about).toContain("nativeBuildVersion");
    expect(about).not.toContain("appVersionLabel(RELEASE_VERSION, RELEASE_BUILD)");
    expect(versionModule).toContain("app.json");
    expect(versionModule).toContain("RELEASE_VERSION");
    expect(versionModule).toContain("RELEASE_BUILD");
  });

  it("prefers the native application version and build number", async () => {
    const { installedAppVersion, appVersionLabel: label } = await import("@/components/appVersion");
    const shown = installedAppVersion("2.4.6", "41");
    expect(shown).toEqual({ version: "2.4.6", build: "41" });
    expect(label(shown.version, shown.build)).toBe("Version 2.4.6 (41)");
  });

  it("uses the config version and build when the native values are null", async () => {
    const { installedAppVersion, appVersionLabel: label } = await import("@/components/appVersion");
    const app = JSON.parse(readFileSync("app.json", "utf8")) as {
      expo: { version: string; android: { versionCode: number } };
    };
    const shown = installedAppVersion(null, null);
    expect(shown).toEqual({ version: app.expo.version, build: String(app.expo.android.versionCode) });
    expect(label(shown.version, shown.build)).toBe(`Version ${app.expo.version} (${app.expo.android.versionCode})`);
  });

  it("uses the Android versionCode when the native build is null on Android", async () => {
    const { installedAppVersion } = await import("@/components/appVersion");
    const app = JSON.parse(readFileSync("app.json", "utf8")) as {
      expo: { version: string; android: { versionCode: number }; ios: { buildNumber: string } };
    };
    const shown = installedAppVersion(null, null, "android");
    expect(shown).toEqual({ version: app.expo.version, build: String(app.expo.android.versionCode) });
    expect(shown.build).not.toBe(app.expo.ios.buildNumber);
  });

  it("uses the iOS build number when the native build is null on iOS", async () => {
    const { installedAppVersion } = await import("@/components/appVersion");
    const app = JSON.parse(readFileSync("app.json", "utf8")) as {
      expo: { version: string; android: { versionCode: number }; ios: { buildNumber: string } };
    };
    const shown = installedAppVersion(null, null, "ios");
    expect(shown).toEqual({ version: app.expo.version, build: app.expo.ios.buildNumber });
    expect(shown.build).not.toBe(String(app.expo.android.versionCode));
    const about = readFileSync("src/app/about.tsx", "utf8");
    expect(about).toContain("Platform.OS");
  });
});
