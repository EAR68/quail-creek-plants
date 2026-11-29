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
        android: {
          adaptiveIcon: {
            foregroundImage: string;
            backgroundImage: string;
            monochromeImage: string;
            backgroundColor: string;
          };
        };
        web: { favicon: string };
      };
    };
    const splash = app.expo.plugins.find(
      (entry): entry is [string, { backgroundColor?: string; image?: string; imageWidth?: number; android?: unknown; ios?: unknown }] =>
        Array.isArray(entry) && entry[0] === "expo-splash-screen",
    );
    expect(splash?.[1].backgroundColor).toBe("#F7EFE2");
    expect(splash?.[1].image).toBe("./assets/images/splash-icon.png");
    expect(splash?.[1].imageWidth).toBe(200);
    expect(splash?.[1].android).toBeUndefined();
    expect(splash?.[1].ios).toBeUndefined();
    expect(app.expo.icon).toBe("./assets/images/icon.png");
    expect(app.expo.android.adaptiveIcon.foregroundImage).toBe("./assets/images/adaptive-foreground.png");
    expect(app.expo.android.adaptiveIcon.backgroundImage).toBe("./assets/images/adaptive-background.png");
    expect(app.expo.android.adaptiveIcon.monochromeImage).toBe("./assets/images/android-monochrome.png");
    expect(app.expo.android.adaptiveIcon.backgroundColor).toBe("#2F5D3A");
    expect(app.expo.web.favicon).toBe("./assets/images/favicon.png");

    const png = PNG.sync.read(readFileSync("assets/images/splash-icon.png"));
    expect(png.width).toBe(png.height);
    const pixel = (x: number, y: number) => {
      const index = (png.width * y + x) << 2;
      return { r: png.data[index] ?? 0, g: png.data[index + 1] ?? 0, b: png.data[index + 2] ?? 0, a: png.data[index + 3] ?? 0 };
    };
    expect(pixel(0, 0).a).toBe(0);
    const center = pixel(png.width >> 1, png.height >> 1);
    expect(center.a).toBeGreaterThan(200);
    const radius = png.width * (360 / 1024);
    const inside = pixel(Math.round(png.width / 2 + radius * 0.5), png.height >> 1);
    const outside = pixel(Math.round(png.width / 2 + radius + 8), png.height >> 1);
    expect(inside.a).toBeGreaterThan(200);
    expect(outside.a).toBe(0);
  });
});
