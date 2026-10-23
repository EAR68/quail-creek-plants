import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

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

describe("app config", () => {
  it("locks the phone build to portrait", () => {
    const app = JSON.parse(readFileSync(join(process.cwd(), "app.json"), "utf8")) as {
      expo: { orientation: string };
    };
    expect(app.expo.orientation).toBe("portrait");
  });

  it("blocks backup and the permissions the release APK does not use", () => {
    const app = JSON.parse(readFileSync(join(process.cwd(), "app.json"), "utf8")) as {
      expo: {
        version?: string;
        android?: {
          package?: string;
          versionCode?: number;
          allowBackup?: boolean;
          permissions?: string[];
          blockedPermissions?: string[];
        };
      };
    };
    const android = app.expo.android;
    expect(app.expo.version).toBe("1.0.1");
    expect(android?.package).toBe("com.ear68.quailcreekwonder");
    expect(android?.versionCode).toBe(6);
    expect(android?.allowBackup).toBe(false);
    expect(android?.blockedPermissions).toEqual([...BLOCKED]);
    expect(android?.permissions).toEqual([...USED]);
  });
});
