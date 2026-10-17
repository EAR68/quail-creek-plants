import { PixelRatio, Platform } from "react-native";

/**
 * Phone text size. On the web the system scale stays at 1 unless a test sets
 * window.__QA_FS before the app reads it. Native already reports the real scale.
 */
export function readFontScale(): number {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const forced = Number((window as Window & { __QA_FS?: number }).__QA_FS);
    if (Number.isFinite(forced) && forced > 0) return forced;
  }
  const reported = PixelRatio.getFontScale();
  return reported > 0 ? reported : 1;
}
