import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { cp, mkdtemp, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { compileModsAsync } from "@expo/config-plugins/build/plugins/mod-compiler.js";
import { describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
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
  "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE",
] as const;

const USED = [
  "android.permission.ACCESS_FINE_LOCATION",
  "android.permission.ACCESS_COARSE_LOCATION",
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.VIBRATE",
  "android.permission.CAMERA",
] as const;

const ABIS = ["armeabi-v7a", "arm64-v8a"] as const;

type AppConfig = {
  expo: {
    orientation?: string;
    owner?: string;
    version?: string;
    plugins?: unknown[];
    extra?: { eas?: { projectId?: string } };
    ios?: {
      supportsTablet?: boolean;
      bundleIdentifier?: string;
      buildNumber?: string;
      infoPlist?: {
        NSLocationWhenInUseUsageDescription?: string;
        NSCameraUsageDescription?: string;
        NSPhotoLibraryUsageDescription?: string;
        NSMotionUsageDescription?: string;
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

type EasConfig = {
  cli: { version?: string; appVersionSource?: string };
  build: {
    staging?: {
      distribution?: string;
      environment?: string;
      env?: Record<string, string>;
      android?: { buildType?: string };
    };
    "staging-ios"?: {
      distribution?: string;
      environment?: string;
      env?: Record<string, string>;
    };
    production: {
      distribution?: string;
      env?: Record<string, string>;
      android?: { buildType?: string };
      ios?: { autoIncrement?: boolean };
    };
    "ios-store"?: {
      distribution?: string;
      environment?: string;
      env?: Record<string, string>;
    };
    "play-store"?: {
      distribution?: string;
      environment?: string;
      env?: Record<string, string>;
      android?: { buildType?: string };
    };
  };
};

function readEas(): EasConfig {
  const text = readFileSync(join(process.cwd(), "eas.json"), "utf8");
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, "")) as EasConfig;
}

type LocationPlugin = {
  locationWhenInUsePermission?: string;
  locationAlwaysAndWhenInUsePermission?: string | false;
  locationAlwaysPermission?: string | false;
  motionUsagePermission?: string | false;
};

function locationPlugin(app: AppConfig): LocationPlugin | undefined {
  const entry = app.expo.plugins?.find(
    (item): item is [string, LocationPlugin] => Array.isArray(item) && item[0] === "expo-location",
  );
  return entry?.[1];
}

async function filesNamed(dir: string, name: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await filesNamed(path, name)));
    else if (entry.name === name) found.push(path);
  }
  return found;
}

async function prebuiltIosInfoPlist(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "qc-ios-prebuild-"));
  try {
    const skipped = new Set(["node_modules", "ios", "android", ".git", "dist", ".expo"]);
    await cp(process.cwd(), root, {
      recursive: true,
      filter(source) {
        const relative = source.slice(process.cwd().length + 1);
        const top = relative.split(/[\\/]/)[0];
        return top.length === 0 || !skipped.has(top);
      },
    });
    await symlink(join(process.cwd(), "node_modules"), join(root, "node_modules"));
    await execFileAsync("npx", ["expo", "prebuild", "--platform", "ios", "--no-install"], {
      cwd: root,
      env: { ...process.env, CI: "1", EXPO_NO_TELEMETRY: "1" },
      timeout: 180000,
    });
    const plists = (await filesNamed(join(root, "ios"), "Info.plist")).filter((path) => !path.includes("/Pods/"));
    expect(plists).toHaveLength(1);
    return await readFile(plists[0], "utf8");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

function buildArchs(app: AppConfig): string[] | undefined {
  const plugin = app.expo.plugins?.find(
    (entry): entry is [string, { android?: { buildArchs?: string[] } }] =>
      Array.isArray(entry) && entry[0] === "expo-build-properties",
  );
  return plugin?.[1].android?.buildArchs;
}

describe("app config", () => {
  it("links this app to the Expo project and keeps store builds off the Android profile", () => {
    const app = readApp();
    expect(app.expo.owner).toBe("ear168");
    expect(app.expo.extra?.eas?.projectId).toBe("f2dc480b-0b75-4f05-9f5b-11c7431af404");
    expect(app.expo.version).toBe("1.0.1");
    expect(app.expo.android?.versionCode).toBe(59);
    expect(app.expo.ios?.buildNumber).toBe("25");

    const eas = readEas();
    expect(eas.cli.appVersionSource).toBe("local");
    expect(eas.build["ios-store"]).toEqual({
      distribution: "store",
      environment: "production",
      env: {
        EXPO_PUBLIC_CATALOG_SOURCE: "remote",
        EXPO_PUBLIC_SUPABASE_URL: "https://uagcaktdfuydmthawjig.supabase.co",
      },
    });
    expect(eas.build["play-store"]).toEqual({
      distribution: "store",
      environment: "production",
      env: {
        EXPO_PUBLIC_CATALOG_SOURCE: "remote",
        EXPO_PUBLIC_SUPABASE_URL: "https://uagcaktdfuydmthawjig.supabase.co",
      },
      android: { buildType: "app-bundle" },
    });
    const stagingUrl = "https://hygtvkiwgcqxmzxjvpwl.supabase.co";
    const stagingEnv = {
      EXPO_PUBLIC_CATALOG_SOURCE: "staging",
      EXPO_PUBLIC_SUPABASE_URL: stagingUrl,
    };
    const universalApk = "armeabi-v7a,arm64-v8a,x86,x86_64";
    expect(eas.build.staging).toEqual({
      distribution: "internal",
      environment: "preview",
      env: { ...stagingEnv, ORG_GRADLE_PROJECT_reactNativeArchitectures: universalApk },
      android: { buildType: "apk" },
    });
    expect(eas.build["staging-ios"]).toEqual({
      distribution: "store",
      environment: "preview",
      env: stagingEnv,
    });
    expect(eas.build["staging-ios"]?.env?.ORG_GRADLE_PROJECT_reactNativeArchitectures).toBeUndefined();
    expect(eas.build.production?.env?.ORG_GRADLE_PROJECT_reactNativeArchitectures).toBeUndefined();
    expect(JSON.stringify(eas.build["ios-store"])).not.toContain("reactNativeArchitectures");
    expect(JSON.stringify(eas.build["play-store"])).not.toContain("reactNativeArchitectures");
    expect(JSON.stringify(eas)).not.toContain("EXPO_PUBLIC_SUPABASE_ANON_KEY");
    expect(eas.build.production?.env?.EXPO_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(eas.build.production?.env?.EXPO_PUBLIC_CATALOG_SOURCE).not.toBe("staging");
    expect(eas.build.production).toEqual({
      distribution: "internal",
      env: { EXPO_PUBLIC_CATALOG_SOURCE: "bundled" },
      android: { buildType: "apk" },
      ios: { autoIncrement: false },
    });
  });

  it("asks iOS only for location while the app is in use", async () => {
    const app = readApp();
    expect(app.expo.version).toBe("1.0.1");
    expect(app.expo.android?.versionCode).toBe(59);
    expect(app.expo.ios?.buildNumber).toBe("25");
    const motion =
      "Wendalong does not use motion data. This message is required by a built-in software library.";
    expect(app.expo.ios?.infoPlist?.NSMotionUsageDescription).toBe(motion);
    expect(locationPlugin(app)).toMatchObject({
      locationWhenInUsePermission: "Wendalong uses your location to show the plants closest to you and to place a plant you add.",
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
    });
    expect(locationPlugin(app)?.motionUsagePermission).not.toBe(false);

    const plist = await prebuiltIosInfoPlist();
    expect(plist).toContain("<key>NSLocationWhenInUseUsageDescription</key>");
    expect(plist).toContain("<key>NSMotionUsageDescription</key>");
    expect(plist).toContain(motion);
    const usage = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]*)<\/string>/g)];
    expect(usage.map((match) => match[1])).toEqual(expect.arrayContaining(["NSMotionUsageDescription", "NSLocationWhenInUseUsageDescription"]));
    for (const match of usage) expect(match[2]).not.toContain("Quail Creek Wonder");
    expect(plist).not.toContain("QuailCreekWonder");
    expect(plist).not.toContain("<key>NSFaceIDUsageDescription</key>");
    expect(plist).not.toContain("<key>NSLocationAlwaysAndWhenInUseUsageDescription</key>");
    expect(plist).not.toContain("<key>NSLocationAlwaysUsageDescription</key>");
    expect(plist).not.toContain("<key>UIBackgroundModes</key>");
  }, 180000);

  it("does not name Quail Creek Wonder in any iOS permission string", () => {
    const app = readApp();
    const info = app.expo.ios?.infoPlist ?? {};
    const permissions = Object.entries(info).filter(([key]) => key.endsWith("UsageDescription"));
    expect(permissions.length).toBeGreaterThan(0);
    for (const [, value] of permissions) expect(String(value)).not.toContain("Quail Creek Wonder");
    const secure = app.expo.plugins?.find(
      (entry): entry is [string, { faceIDPermission?: string | false }] =>
        Array.isArray(entry) && entry[0] === "expo-secure-store",
    );
    expect(secure?.[1].faceIDPermission).toBe(false);
  });

  it("identifies the iOS app and explains location in plain words", () => {
    const app = readApp();
    const ios = app.expo.ios;
    expect(ios?.bundleIdentifier).toBe("com.ear68.quailcreekwonder");
    expect(ios?.buildNumber).toBe("25");
    expect(ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(ios?.infoPlist?.NSLocationWhenInUseUsageDescription).toBe(
      "Wendalong uses your location to show the plants closest to you and to place a plant you add.",
    );
    expect(ios?.infoPlist?.NSCameraUsageDescription).toBe("Wendalong uses the camera to photograph a plant.");
    expect(ios?.infoPlist?.NSPhotoLibraryUsageDescription).toBe(
      "Wendalong uses your photo library so you can add a photo of a plant.",
    );
    expect(app.expo.android?.versionCode).toBe(59);
  });

  it("locks the phone build to portrait", () => {
    expect(readApp().expo.orientation).toBe("portrait");
  });

  it("keeps iPad support off so the layout stays a phone", () => {
    expect(readApp().expo.ios?.supportsTablet).toBe(false);
  });

  it("blocks backup and the permissions the release APK does not use", () => {
    const app = readApp();
    const android = app.expo.android;
    expect(app.expo.version).toBe("1.0.1");
    expect(android?.package).toBe("com.ear68.quailcreekwonder");
    expect(android?.versionCode).toBe(59);
    expect(android?.allowBackup).toBe(false);
    expect(android?.blockedPermissions).toEqual([...BLOCKED]);
    expect(android?.permissions).toEqual([...USED]);
  });

  it("blocks the Play install referrer permission added by expo-application", () => {
    const referrer = "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE";
    const blocked = readApp().expo.android?.blockedPermissions ?? [];
    expect(blocked).toContain(referrer);
    const { addBlockedPermissions } = require(
      join(process.cwd(), "node_modules/@expo/config-plugins/build/android/Permissions.js"),
    ) as {
      addBlockedPermissions: (
        manifest: { manifest: { "uses-permission": { $: Record<string, string> }[] } },
        permissions: string[],
      ) => { manifest: { "uses-permission": { $: Record<string, string> }[] } };
    };
    const merged = addBlockedPermissions(
      { manifest: { "uses-permission": [{ $: { "android:name": referrer } }] } },
      blocked,
    );
    const entry = merged.manifest["uses-permission"].find((item) => item.$["android:name"] === referrer);
    expect(entry?.$["tools:node"]).toBe("remove");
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
