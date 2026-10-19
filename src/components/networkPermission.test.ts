import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { networkBecameReachable } from "@/components/mapRecovery";

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("offline detection without Wi-Fi state", () => {
  it("uses connection flags only, which ConnectivityManager provides", () => {
    expect(networkBecameReachable({ isConnected: false, isInternetReachable: false }, { isConnected: true, isInternetReachable: true })).toBe(true);
    expect(
      networkBecameReachable(
        { isConnected: true, isInternetReachable: false },
        { isConnected: false, isInternetReachable: false },
      ),
    ).toBe(false);
    const moduleSource = readFileSync(
      join(process.cwd(), "node_modules/expo-network/android/src/main/java/expo/modules/network/NetworkModule.kt"),
      "utf8",
    );
    const utils = readFileSync(
      join(process.cwd(), "node_modules/expo-network/android/src/main/java/expo/modules/network/NetworkUtils.kt"),
      "utf8",
    );
    expect(utils).not.toContain("WifiManager");
    expect(utils).toContain("ACCESS_NETWORK_STATE");
    const fetchStart = moduleSource.indexOf("private fun fetchNetworkState");
    const fetchEnd = moduleSource.indexOf("private val wifiInfo");
    expect(fetchStart).toBeGreaterThan(0);
    expect(moduleSource.slice(fetchStart, fetchEnd)).not.toContain("Wifi");
    expect(moduleSource.indexOf("getIpAddressAsync")).toBeGreaterThan(0);
    expect(moduleSource.slice(moduleSource.indexOf("getIpAddressAsync"))).toContain("wifiInfo");
    const app = sourceFiles(join(process.cwd(), "src"))
      .filter((path) => !path.endsWith("networkPermission.test.ts"))
      .map((path) => readFileSync(path, "utf8"))
      .join("\n");
    expect(app).not.toContain("getIpAddressAsync");
  });
});
