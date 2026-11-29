import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { CARD_SCROLL_GUTTER } from "@/components/plantCard";
import {
  privateYardCardChip,
  privateYardChipBox,
  privateYardChipType,
  shortYardCloseLayout,
  yardNameClearance,
} from "@/components/privateYardChip";
import { PRIVATE_YARD_LABEL, PRIVATE_YARD_SHORT_LABEL } from "@/data/yardExactSpotCopy";
import { theme } from "@/theme/theme";

const phone = {
  viewportWidth: 390,
  mapHeight: 772,
  plantName: "Orange Jubilee (Orange Bells)",
};

describe("private yard card chip", () => {
  it("uses the 18pt semibold body size and scales with the text size", () => {
    expect(privateYardChipBox).toMatchObject({
      backgroundColor: "#EADBC2",
      borderColor: "#A3402A",
      borderWidth: 2,
      borderRadius: 24,
      minHeight: 48,
    });
    expect(privateYardChipType(1)).toEqual({ fontSize: 18, lineHeight: 28, fontWeight: "600" });
    expect(privateYardChipType(1.5)).toEqual({ fontSize: 27, lineHeight: 42, fontWeight: "600" });
    expect(privateYardChipType(2)).toEqual({ fontSize: 36, lineHeight: 56, fontWeight: "600" });
  });

  it("shows the full sentence on the card when it fits above the buttons, and the short line when it does not", () => {
    expect(PRIVATE_YARD_SHORT_LABEL).toBe("🏡 Private yard");
    expect(PRIVATE_YARD_LABEL).toBe("🏡 Private yard · Please view from the path");
    expect(privateYardCardChip({ ...phone, fontScale: 1 })).toBe("full");
    expect(privateYardCardChip({ ...phone, fontScale: 1.5 })).toBe("short");
    expect(privateYardCardChip({ ...phone, fontScale: 2 })).toBe("short");
    expect(
      privateYardCardChip({
        fontScale: 2,
        viewportWidth: 390,
        mapHeight: 1600,
        plantName: "Oak",
      }),
    ).toBe("full");

    const chip = readFileSync("src/components/PrivateYardChip.tsx", "utf8");
    expect(chip).toContain("PRIVATE_YARD_LABEL");
    expect(chip).toContain("PRIVATE_YARD_SHORT_LABEL");
    expect(chip).toContain("accessibilityLabel={PRIVATE_YARD_LABEL}");
    expect(chip).not.toContain("numberOfLines");

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const detail = readFileSync("src/app/plant/[id].tsx", "utf8");
    expect(map).toContain("privateYardCardChip");
    expect(map).toContain("<PrivateYardChip");
    expect(detail).toContain("<PrivateYardChip />");
    expect(detail).not.toContain('text="short"');
  });

  it("moves the short chip into the Close row and keeps the plant name fully in view", () => {
    const phone = shortYardCloseLayout(390, 2);
    expect(phone.chipWidth + theme.space.sm + phone.closeWidth).toBeGreaterThan(phone.inner);
    expect(phone.wrapped).toBe(true);
    const wide = shortYardCloseLayout(900, 1);
    expect(wide.chipWidth + theme.space.sm + wide.closeWidth).toBeLessThanOrEqual(wide.inner);
    expect(wide.wrapped).toBe(false);

    const clipped = yardNameClearance({
      fontScale: 2,
      viewportWidth: 390,
      mapHeight: 772,
      plantName: "Orange Jubilee (Orange Bells)",
    });
    expect(clipped.extra).toBeGreaterThan(0);
    expect(clipped.scrollRoom).toBeGreaterThanOrEqual(clipped.nameHeight);

    const roomy = yardNameClearance({
      fontScale: 2,
      viewportWidth: 390,
      mapHeight: 2000,
      plantName: "Oak",
    });
    expect(roomy.extra).toBe(0);
    expect(roomy.scrollRoom).toBeGreaterThanOrEqual(roomy.nameHeight);

    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const closeAt = map.indexOf("yardCloseRow");
    const shortAt = map.indexOf('text="short"');
    const scrollAt = map.indexOf("sheetScroll");
    expect(closeAt).toBeGreaterThan(-1);
    expect(shortAt).toBeGreaterThan(closeAt);
    expect(shortAt).toBeLessThan(scrollAt);
    expect(map).toContain("yardNameClearance");
    expect(map).toContain('text="short" compact');
    const fullChip = map.indexOf('yardChip === "full" ? <PrivateYardChip />');
    expect(fullChip).toBeGreaterThan(scrollAt);
  });

  it("keeps card text clear of the persistent scrollbar", () => {
    expect(CARD_SCROLL_GUTTER).toBe(12);
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    expect(map).toContain("paddingRight: CARD_SCROLL_GUTTER");
  });

  it("keeps a persistent scrollbar on the card when the body is taller than the space", () => {
    const map = readFileSync("src/app/(tabs)/map.tsx", "utf8");
    const offline = readFileSync("src/components/OfflineMapCard.tsx", "utf8");
    const bar = readFileSync("src/components/persistentScroll.ts", "utf8");
    expect(bar).toContain('scrollbarWidth: "thin"');
    expect(bar).toContain('scrollbarColor: "#2F5D3A #F6F0E4"');
    expect(map).toContain("persistentScrollbar={cardScrolls}");
    expect(map).toContain("flashScrollIndicators");
    expect(map).toContain("persistentScrollStyle");
    expect(map).toContain("scrollContent > scrollViewport");
    expect(offline).toContain("persistentScrollStyle");
    expect(offline).toContain("persistentScrollbar={scroll}");
  });
});
