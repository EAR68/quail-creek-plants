import { HOME_LIST_CACHE_MAX_AGE_MS } from "@/data/homeListOrder";

export type DeviceFix = {
  latitude: number;
  longitude: number;
  ageMs: number;
  provider: string;
};

/**
 * Read gps, network, or the platform fused provider from LocationManager.
 * expo-location only asks the Play Services fused client, which this AOSP image does not have.
 */
export async function readDeviceFix(): Promise<DeviceFix | null> {
  try {
    const { requireNativeModule } = await import("expo-modules-core");
    const native = requireNativeModule<{
      readDeviceFix: () => Promise<Partial<DeviceFix> | null>;
    }>("QcLocation");
    const fix = await native.readDeviceFix();
    if (!fix || typeof fix.latitude !== "number" || typeof fix.longitude !== "number") return null;
    const ageMs = typeof fix.ageMs === "number" ? fix.ageMs : 0;
    if (ageMs < 0 || ageMs > HOME_LIST_CACHE_MAX_AGE_MS) return null;
    return {
      latitude: fix.latitude,
      longitude: fix.longitude,
      ageMs,
      provider: typeof fix.provider === "string" && fix.provider.length > 0 ? fix.provider : "unknown",
    };
  } catch {
    return null;
  }
}
