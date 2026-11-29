import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Where plant-spot screenshots are written. Unset uses a temp directory. */
export function resolvePlantSpotsScreenshotDir(
  env: Record<string, string | undefined> = process.env,
  options?: { fallbackDir?: string; mkdir?: (dir: string) => void },
): string | null {
  const configured = env.PLANT_SPOTS_SCREENSHOT_DIR?.trim();
  const dir = configured || options?.fallbackDir || join(tmpdir(), "quail-creek-plant-spots");
  const mkdir = options?.mkdir ?? ((path: string) => mkdirSync(path, { recursive: true }));
  try {
    mkdir(dir);
    return dir;
  } catch {
    return null;
  }
}
