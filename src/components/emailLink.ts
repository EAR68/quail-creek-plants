import { measureText } from "@/components/measuredText";

const BREAK_AFTER_AT = "\u200b";

/** Extra left padding so a 2.0 font scale does not clip the first letter. */
export const EMAIL_INSET = 16;

/** Display text only. A zero-width space after @ lets the address break there. */
export function emailLinkText(address: string): string {
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) return address;
  return `${address.slice(0, at + 1)}${BREAK_AFTER_AT}${address.slice(at + 1)}`;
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
