/** Shown in About, for example "Version 1.0.1 (4)". */
export function appVersionLabel(version: string, build: number | string): string {
  return `Version ${String(version).trim()} (${String(build).trim()})`;
}
