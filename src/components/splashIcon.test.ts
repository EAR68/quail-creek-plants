import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

const { PNG } = createRequire(__filename)("pngjs") as {
  PNG: { sync: { read(buffer: Buffer): { width: number; height: number; data: Uint8Array } } };
};

describe("splash icon", () => {
  it("keeps a round logo inside a transparent canvas and uses sand on both platforms", () => {
    const app = JSON.parse(readFileSync("app.json", "utf8")) as {
      expo: {
        icon: string;
        plugins: unknown[];
        android: { adaptiveIcon: { foregroundImage: string } };
      };
    };
    const splash = app.expo.plugins.find(
      (entry): entry is [string, { backgroundColor?: string; image?: string; android?: { imageWidth?: number; backgroundColor?: string }; ios?: { imageWidth?: number; resizeMode?: string; backgroundColor?: string } }] =>
        Array.isArray(entry) && entry[0] === "expo-splash-screen",
    );
    expect(splash?.[1].backgroundColor).toBe("#F7EFE2");
    expect(splash?.[1].image).toBe("./assets/images/splash-icon.png");
    expect(splash?.[1].android?.imageWidth).toBe(288);
    expect(splash?.[1].android?.backgroundColor).toBe("#F7EFE2");
    expect(splash?.[1].ios?.imageWidth).toBe(234);
    expect(Math.round((234 * 192) / 288)).toBe(156);
    expect(splash?.[1].ios?.resizeMode).toBe("contain");
    expect(splash?.[1].ios?.backgroundColor).toBe("#F7EFE2");
    expect(app.expo.icon).toBe("./assets/images/icon.png");
    expect(app.expo.android.adaptiveIcon.foregroundImage).toBe("./assets/images/adaptive-icon.png");

    const png = PNG.sync.read(readFileSync("assets/images/splash-icon.png"));
    expect(png.width).toBe(png.height);
    const pixel = (x: number, y: number) => {
      const index = (png.width * y + x) << 2;
      return { r: png.data[index] ?? 0, g: png.data[index + 1] ?? 0, b: png.data[index + 2] ?? 0, a: png.data[index + 3] ?? 0 };
    };
    expect(pixel(0, 0).a).toBe(0);
    const center = pixel(png.width >> 1, png.height >> 1);
    expect(center.a).toBeGreaterThan(200);
    const radius = png.width * (192 / 288) / 2;
    const inside = pixel(Math.round(png.width / 2 + radius * 0.5), png.height >> 1);
    const outside = pixel(Math.round(png.width / 2 + radius + 8), png.height >> 1);
    expect(inside.a).toBeGreaterThan(200);
    expect(outside.a).toBe(0);
  });
});
