import appConfig from "../../app.json";

/** APK versionName. Used when the native version is null, as in tests and on web. */
export const RELEASE_VERSION = appConfig.expo.version;

/** Android versionCode. Used when the native build number is null. */
export const RELEASE_BUILD = appConfig.expo.android.versionCode;

/** Shown in About, for example "Version 1.0.1 (12)". */
export function appVersionLabel(version: string, build: number | string): string {
  return `Version ${String(version).trim()} (${String(build).trim()})`;
}

/**
 * iOS and Android both read expo-application. A null native value, which is
 * what tests and web see, falls back to the matching app.json value.
 */
export function installedAppVersion(
  nativeApplicationVersion: string | null,
  nativeBuildVersion: string | null,
  fallbackVersion: string = RELEASE_VERSION,
  fallbackBuild: number | string = RELEASE_BUILD,
): { version: string; build: string } {
  return {
    version: nativeApplicationVersion ?? fallbackVersion,
    build: String(nativeBuildVersion ?? fallbackBuild),
  };
}
