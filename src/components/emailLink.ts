import { measureText } from "@/components/measuredText";

const BREAK_AFTER_AT = "\u200b";
const KEEP_TOGETHER = "\u2060";

/** Prefer a break after @, and keep ".com" on the domain. */
export function emailLinkText(address: string): string {
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return address;
  const head = address.slice(0, at + 1);
  const tail = address.slice(at + 1).replaceAll(".", `${KEEP_TOGETHER}.${KEEP_TOGETHER}`);
  return `${head}${BREAK_AFTER_AT}${tail}`;
}

/** One line when the address fits. Otherwise the local part and the domain. */
export function emailLinkLines(address: string, contentWidth: number, fontScale: number): string[] {
  const at = address.lastIndexOf("@");
  if (at <= 0) return [address];
  const head = address.slice(0, at + 1);
  const tail = address.slice(at + 1);
  const size = 18 * Math.max(0.1, Number(fontScale) || 1);
  if (measureText(address, size, "semibold") <= contentWidth) return [address];
  return [head, tail];
}
