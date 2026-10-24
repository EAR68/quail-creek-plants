import appConfig from "../../app.json";

/** APK versionName. About and the package version both follow app.json. */
export const RELEASE_VERSION = appConfig.expo.version;

/** Android versionCode from the same app.json the release APK uses. */
export const RELEASE_BUILD = appConfig.expo.android.versionCode;

/** Shown in About, for example "Version 1.0.1 (10)". */
export function appVersionLabel(version: string, build: number | string): string {
  return `Version ${String(version).trim()} (${String(build).trim()})`;
}
