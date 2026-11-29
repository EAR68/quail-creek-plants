/**
 * Pin icons drawn as SVG, then copied onto a canvas before map.addImage.
 * Each icon keeps a flat signature color at its center so a blank white
 * blob fails a pixel check.
 */
export const PIN_ICON_PX = 64;

export type PinIconKind = "leaf" | "cactus" | "flower";

export type PinIcon = {
  kind: PinIconKind;
  /** Opaque center color, sampled at the middle pixel. */
  rgb: readonly [number, number, number];
  svg: string;
};

const leaf = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <path d="M32 4 C54 18 60 40 32 60 C4 40 10 18 32 4 Z" fill="#B6F25A" stroke="#145214" stroke-width="4" stroke-linejoin="round"/>
  <path d="M32 14 V24" stroke="#145214" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M32 42 V54" stroke="#145214" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M32 22 L20 16" stroke="#145214" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M32 46 L46 38" stroke="#145214" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`;

const cactus = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect x="10" y="26" width="16" height="14" rx="7" fill="#5CDB3A" stroke="#145214" stroke-width="3"/>
  <rect x="38" y="20" width="16" height="14" rx="7" fill="#5CDB3A" stroke="#145214" stroke-width="3"/>
  <rect x="24" y="14" width="16" height="42" rx="8" fill="#5CDB3A" stroke="#145214" stroke-width="3"/>
  <circle cx="32" cy="12" r="5" fill="#FF3B6A"/>
</svg>`;

const flower = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <circle cx="32" cy="14" r="11" fill="#FFE14A" stroke="#145214" stroke-width="2"/>
  <circle cx="50" cy="30" r="11" fill="#FFE14A" stroke="#145214" stroke-width="2"/>
  <circle cx="43" cy="50" r="11" fill="#FFE14A" stroke="#145214" stroke-width="2"/>
  <circle cx="21" cy="50" r="11" fill="#FFE14A" stroke="#145214" stroke-width="2"/>
  <circle cx="14" cy="30" r="11" fill="#FFE14A" stroke="#145214" stroke-width="2"/>
  <circle cx="32" cy="32" r="8" fill="#FF5A1F"/>
</svg>`;

export const pinIcons: Record<PinIconKind, PinIcon> = {
  leaf: { kind: "leaf", rgb: [182, 242, 90], svg: leaf },
  cactus: { kind: "cactus", rgb: [92, 219, 58], svg: cactus },
  flower: { kind: "flower", rgb: [255, 90, 31], svg: flower },
};

export const pinIconKinds = Object.keys(pinIcons) as PinIconKind[];

export function pinIconKind(glyph?: string): PinIconKind {
  const text = glyph ?? "";
  if (text.includes("🌵")) return "cactus";
  if (text.includes("🌼") || text.includes("🌸")) return "flower";
  return "leaf";
}
