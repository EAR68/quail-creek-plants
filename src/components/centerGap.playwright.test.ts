import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { mapZoomButtonBox } from "@/components/mapZoom";
import { toolRowLayout } from "@/components/toolRow";

const GL_ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"];

async function launchBrowser(): Promise<Browser | null> {
  try {
    return await chromium.launch({ headless: true, args: GL_ARGS });
  } catch {
    for (const executablePath of ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter((path) => existsSync(path))) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: GL_ARGS });
      } catch {
        // Next.
      }
    }
  }
  return null;
}

const pins: MapPinInput[] = [
  { id: "ocotillo", name: "Ocotillo", number: 1, latitude: 31.89368, longitude: -110.94342, color: "#2F5D3A", glyph: "🌵" },
];

describe("Center on me: a measured 16dp from the zoom column at 1x-2x (VC50 item 8, VC55-02)", () => {
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let browser: Browser | null = null;

  beforeAll(async () => {
    const html = buildMapHtml(pins);
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no test server");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await launchBrowser();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 30_000);

  for (const scale of [1, 1.3, 1.5, 2]) {
  for (const width of [411, 390, 360]) {
    it(`at ${scale}x and ${width}dp wide the drawn zoom column is clear of the top stack and Show list / Filters (VC55-02)`, async (ctx) => {
      if (!browser) return ctx.skip();
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      try {
        await page.goto(origin + "/", { waitUntil: "load" });
        await page.waitForFunction(() => Boolean(document.querySelector(".maplibregl-ctrl-group")), undefined, { timeout: 30000 });
        const zoom = mapZoomButtonBox(scale, width);
        await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), {
          titleTop: 12, zoomTop: 12, rightInset: 8, zoomButton: zoom.size, fontScale: scale, toolsTop: 300, sheetHeight: 0,
        });
        await page.waitForTimeout(200);
        // The group's 2px outline is part of what QA sees.
        const zoomLeft = await page.evaluate(() => document.querySelector(".maplibregl-ctrl-group")!.getBoundingClientRect().left - 2);
        const tools = toolRowLayout(scale, width, zoom.columnWidth);
        const centerRight = 16 + tools.centerWidth;
        const toolsRight = 16 + tools.panelWidth;
        const gap = zoomLeft - centerRight;
        // Never closer than 8dp. Where the controls use the full column left of the
        // zoom card (1.5x, 2x, stacked, and 1.3x side by side under Center on me) it is 16dp.
        expect(gap).toBeGreaterThanOrEqual(8);
        expect(zoomLeft - toolsRight).toBeGreaterThanOrEqual(8);
        if (tools.centerWidth >= tools.room - 0.5) {
          expect(gap).toBeGreaterThanOrEqual(15.5);
          expect(gap).toBeLessThanOrEqual(18);
        }
      } finally {
        await page.close();
      }
    }, 60000);
  }
  }
});
