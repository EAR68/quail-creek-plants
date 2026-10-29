import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { compileModsAsync } from "@expo/config-plugins/build/plugins/mod-compiler.js";
import { describe, expect, it } from "vitest";

const require = createRequire(join(process.cwd(), "package.json"));
const { withAndroidBuildProperties } = require(
  join(process.cwd(), "node_modules/expo-build-properties/build/android.js"),
) as {
  withAndroidBuildProperties: (
    config: { name: string; slug: string },
    props: { android?: { buildArchs?: string[] } },
  ) => { name: string; slug: string };
};

const BLOCKED = [
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.ACCESS_WIFI_STATE",
] as const;

const USED = [
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.VIBRATE",
] as const;

const ABIS = ["armeabi-v7a", "arm64-v8a"] as const;

type AppConfig = {
  expo: {
    orientation?: string;
    version?: string;
    plugins?: unknown[];
    ios?: {
      bundleIdentifier?: string;
      buildNumber?: string;
      infoPlist?: {
        NSLocationWhenInUseUsageDescription?: string;
        ITSAppUsesNonExemptEncryption?: boolean;
      };
    };
    android?: {
      package?: string;
      versionCode?: number;
      allowBackup?: boolean;
      permissions?: string[];
      blockedPermissions?: string[];
    };
  };
};

function readApp(): AppConfig {
  return JSON.parse(readFileSync(join(process.cwd(), "app.json"), "utf8")) as AppConfig;
}

function buildArchs(app: AppConfig): string[] | undefined {
  const plugin = app.expo.plugins?.find(
    (entry): entry is [string, { android?: { buildArchs?: string[] } }] =>
      Array.isArray(entry) && entry[0] === "expo-build-properties",
  );
  return plugin?.[1].android?.buildArchs;
}

describe("app config", () => {
  it("identifies the iOS app and explains location in plain words", () => {
    const app = readApp();
    const ios = app.expo.ios;
    expect(ios?.bundleIdentifier).toBe("com.ear68.quailcreekwonder");
    expect(ios?.buildNumber).toBe("1");
    expect(ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(ios?.infoPlist?.NSLocationWhenInUseUsageDescription).toBe(
      "Quail Creek Wonder uses your location to show the plants closest to you.",
    );
    expect(app.expo.android?.versionCode).toBe(25);
  });

  it("locks the phone build to portrait", () => {
    expect(readApp().expo.orientation).toBe("portrait");
  });

  it("blocks backup and the permissions the release APK does not use", () => {
    const app = readApp();
    const android = app.expo.android;
    expect(app.expo.version).toBe("1.0.1");
    expect(android?.package).toBe("com.ear68.quailcreekwonder");
    expect(android?.versionCode).toBe(25);
    expect(android?.allowBackup).toBe(false);
    expect(android?.blockedPermissions).toEqual([...BLOCKED]);
    expect(android?.permissions).toEqual([...USED]);
  });

  it("VC6-01 pins armeabi-v7a and arm64-v8a for prebuild", async () => {
    const archs = buildArchs(readApp());
    expect(archs).toEqual([...ABIS]);
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["expo-build-properties"]).toMatch(/^~57\./);

    const root = await mkdtemp(join(tmpdir(), "vc6-abi-"));
    try {
      const android = join(root, "android");
      await mkdir(android);
      await writeFile(
        join(android, "gradle.properties"),
        "reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64\nandroid.useAndroidX=true\n",
      );
      const config = withAndroidBuildProperties(
        { name: "Quail Creek Wonder", slug: "quail-creek-plants" },
        { android: { buildArchs: archs } },
      );
      await compileModsAsync(config, { projectRoot: root, platforms: ["android"] });
      const properties = await readFile(join(android, "gradle.properties"), "utf8");
      expect(properties).toContain(`reactNativeArchitectures=${ABIS.join(",")}`);
      expect(properties).not.toContain("x86");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
