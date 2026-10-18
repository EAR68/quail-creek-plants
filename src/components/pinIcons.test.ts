import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { PIN_ICON_PX, pinIconKind, pinIcons } from "@/components/pinIcons";

describe("pin icons", () => {
  it("paints a signature color in the center of each icon", async () => {
    for (const icon of Object.values(pinIcons)) {
      const { data, info } = await sharp(Buffer.from(icon.svg)).ensureAlpha().raw().toBuffer({
        resolveWithObject: true,
      });
      expect(info.width).toBe(PIN_ICON_PX);
      expect(info.height).toBe(PIN_ICON_PX);
      const offset = (32 * info.width + 32) * info.channels;
      expect([data[offset], data[offset + 1], data[offset + 2], data[offset + 3]]).toEqual([
        icon.rgb[0],
        icon.rgb[1],
        icon.rgb[2],
        255,
      ]);
      const white =
        data[offset] > 230 && data[offset + 1] > 230 && data[offset + 2] > 230;
      expect(white).toBe(false);
    }
  });

  it("picks a cactus, flower, or leaf from the plant glyph", () => {
    expect(pinIconKind("🌵")).toBe("cactus");
    expect(pinIconKind("🌼")).toBe("flower");
    expect(pinIconKind("🌿")).toBe("leaf");
    expect(pinIconKind(undefined)).toBe("leaf");
  });
});
