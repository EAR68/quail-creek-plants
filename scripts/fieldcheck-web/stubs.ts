// Web stubs for the Field check harness (vc56 UI shots). No network, no GPS, no sign-in.
type Win = Window & { __online?: boolean };
const online = () => (window as Win).__online !== false;
export const Accuracy = { High: 4, Balanced: 3, BestForNavigation: 6 };
export async function getForegroundPermissionsAsync() { return { granted: false, status: "denied", canAskAgain: false }; }
export async function requestForegroundPermissionsAsync() { return getForegroundPermissionsAsync(); }
export async function watchPositionAsync() { return { remove() {} }; }
export async function getCurrentPositionAsync() { throw new Error("no gps in harness"); }
export async function getLastKnownPositionAsync() { return null; }
export async function hasServicesEnabledAsync() { return false; }
export async function getNetworkStateAsync() { return { isConnected: online(), isInternetReachable: online(), type: online() ? "WIFI" : "NONE" }; }
export function addNetworkStateListener() { return { remove() {} }; }
export const NetworkStateType = { NONE: "NONE", WIFI: "WIFI" };
export default {};
export function requireOptionalNativeModule() { return null; }
export function requireNativeModule() { return {}; }
export class EventEmitter { addListener() { return { remove() {} }; } removeAllListeners() {} emit() {} }
export class NativeModule {}
export class SharedObject {}
export const Platform = { OS: "web" };
export class SharedRef {}
export function installOnUIRuntime() {}
export function registerWebModule(cls: new () => unknown) { try { return new cls(); } catch { return {}; } }
export async function reloadAppAsync() {}
export function requireNativeViewManager() { return () => null; }
export const uuid = { v4: () => "00000000-0000-4000-8000-000000000000" };
export class CodedError extends Error {}
export class UnavailabilityError extends Error {}
export const LegacyEventEmitter = EventEmitter;
export const PermissionStatus = { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" };
export function createPermissionHook() { return () => [null, async () => null, async () => null]; }
