import appConfig from "../../app.json";

/** APK versionName. Used when the native version is null, as in tests and on web. */
export const RELEASE_VERSION = appConfig.expo.version;

/** Android versionCode. Used when the native build is null on Android and web. */
export const RELEASE_BUILD = appConfig.expo.android.versionCode;

/** Shown in About, for example "Version 1.0.1 (12)". */
export function appVersionLabel(version: string, build: number | string): string {
  return `Version ${String(version).trim()} (${String(build).trim()})`;
}

/** iOS uses its build number. Android and web use the Android versionCode. */
export function configBuild(platform: string): string {
  if (platform === "ios") return String(appConfig.expo.ios.buildNumber);
  return String(RELEASE_BUILD);
}

/**
 * iOS and Android both read expo-application. A null native value, which is
 * what tests and web see, falls back to that platform's app.json build.
 */
export function installedAppVersion(
  nativeApplicationVersion: string | null,
  nativeBuildVersion: string | null,
  platform: string = "android",
): { version: string; build: string } {
  return {
    version: nativeApplicationVersion ?? RELEASE_VERSION,
    build: String(nativeBuildVersion ?? configBuild(platform)),
  };
}
