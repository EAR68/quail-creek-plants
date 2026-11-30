import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";

const GL_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--enable-unsafe-swiftshader",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

async function launchBrowser(): Promise<Browser | null> {
  const candidates = [process.env.CHROME_PATH, process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
    .filter((path): path is string => typeof path === "string" && existsSync(path));
  try {
    return await chromium.launch({ headless: true, args: GL_ARGS });
  } catch {
    // Try an installed browser.
  }
  for (const executablePath of candidates) {
    try {
      return await chromium.launch({ executablePath, headless: true, args: GL_ARGS });
    } catch {
      // Next.
    }
  }
  return null;
}

const base = { latitude: 31.89368, longitude: -110.94342, color: "#2F5D3A", glyph: "🌵" };
const allPins: MapPinInput[] = [
  { ...base, id: "ocotillo", name: "Ocotillo", number: 1 },
  { ...base, id: "ocotillo", name: "Ocotillo", number: 2, latitude: 31.8941, longitude: -110.9429 },
  { ...base, id: "lantana", name: "Lantana", number: 1, latitude: 31.8933, longitude: -110.9440 },
];
const spotPins: MapPinInput[] = [
  { ...allPins[0], numbered: true, color: "#A3402A", radius: 36 },
  { ...allPins[1], numbered: true, color: "#A3402A" },
  { ...allPins[2], opacity: 0.35, tappable: false },
];
const fieldPins: MapPinInput[] = allPins.map((pin) => ({ ...pin, chip: `${pin.name} ${pin.number}` }));

type Win = {
  __qcMap: {
    loaded: () => boolean;
    getLayer: (id: string) => unknown;
    getSource: (id: string) => { getData?: () => Promise<{ features: { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }[] }> } | undefined;
    getPaintProperty: (layer: string, prop: string) => unknown;
    getLayoutProperty: (layer: string, prop: string) => unknown;
    getPadding: () => { top: number; right: number; bottom: number; left: number };
    getContainer: () => HTMLElement;
  };
  __reloadMarker?: number;
  setPins: (pins: MapPinInput[]) => void;
  setChrome: (chrome: Record<string, number>) => void;
};

describe("map page updates without a reload (VC47-01, VC47-02) and centered move layout (VC47-05)", () => {
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let browser: Browser | null = null;
  const pages: Record<string, string> = {
    "/spot": buildMapHtml(spotPins),
    "/field": buildMapHtml(fieldPins, { fieldCheck: true }),
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(pages[req.url ?? "/spot"] ?? pages["/spot"]);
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

  async function open(path: string): Promise<Page> {
    if (!browser) throw new Error("no browser");
    const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
    await page.goto(origin + path, { waitUntil: "load" });
    await page.waitForFunction(() => {
      const map = (window as unknown as Win).__qcMap;
      return Boolean(map && map.loaded() && map.getLayer("pin-body"));
    }, undefined, { timeout: 30000 });
    await page.evaluate(() => { (window as unknown as Win).__reloadMarker = 7; });
    return page;
  }

  it("VC47-02: setPins leaves spot mode in the same page: no spot pins, full-opacity clusters", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/spot");
    try {
      const before = await page.evaluate(() => {
        const map = (window as unknown as Win).__qcMap;
        return { spot: Boolean(map.getLayer("spot-pin-body")), opacity: map.getPaintProperty("clusters", "circle-opacity") };
      });
      expect(before).toEqual({ spot: true, opacity: 0.35 });
      const after = await page.evaluate(async (pins) => {
        const win = window as unknown as Win;
        win.setPins(pins);
        const map = win.__qcMap;
        const data = await map.getSource("plants")?.getData?.();
        return {
          marker: win.__reloadMarker,
          spot: Boolean(map.getLayer("spot-pin-body")),
          opacity: map.getPaintProperty("clusters", "circle-opacity"),
          features: data?.features.length ?? -1,
          faded: (data?.features ?? []).filter((feature) => Number(feature.properties.opacity ?? 1) < 1).length,
        };
      }, allPins);
      expect(after).toEqual({ marker: 7, spot: false, opacity: 1, features: 3, faded: 0 });
    } finally {
      await page.close();
    }
  }, 60000);

  it("VC47-01: a queued move shows at its new spot in the same page", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/field");
    try {
      const moved = fieldPins.map((pin, index) => (index === 0 ? { ...pin, latitude: 31.8939, waiting: true } : pin));
      const result = await page.evaluate(async (pins) => {
        const win = window as unknown as Win;
        win.setPins(pins);
        const data = await win.__qcMap.getSource("plants")?.getData?.();
        const first = data?.features.find((feature) => feature.properties.id === "ocotillo" && Number(feature.properties.number) === 1);
        return { marker: win.__reloadMarker, lat: first?.geometry.coordinates[1], waiting: first?.properties.waiting };
      }, moved);
      expect(result).toEqual({ marker: 7, lat: 31.8939, waiting: 1 });
    } finally {
      await page.close();
    }
  }, 60000);

  it("VC47-05: move mode centers the target in the strip and drops the on-map pin label", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/field");
    try {
      const result = await page.evaluate(() => {
        const win = window as unknown as Win;
        win.setChrome({ titleTop: 40, zoomTop: 140, toolsTop: 260, rightInset: 8, zoomButton: 48, zoomHeight: 96, controlsRight: 227, fieldCheck: 1, moveTop: 140, movePanel: 420, fieldCover: 420, fontScale: 1 });
        const map = win.__qcMap;
        const cross = document.getElementById("move-crosshair")?.getBoundingClientRect();
        const box = map.getContainer().getBoundingClientRect();
        return {
          padding: map.getPadding(),
          crossX: cross ? cross.left + cross.width / 2 : -1,
          crossY: cross ? cross.top + cross.height / 2 : -1,
          width: box.width,
          label: map.getLayoutProperty("pin-label", "visibility"),
        };
      });
      expect(result.padding.left).toBe(0);
      expect(result.padding.right).toBe(0);
      expect(Math.abs(result.crossX - result.width / 2)).toBeLessThanOrEqual(1);
      expect(Math.abs(result.crossY - (140 + (915 - 140 - 420) / 2))).toBeLessThanOrEqual(1);
      expect(result.label).toBe("none");
      const back = await page.evaluate(() => {
        const win = window as unknown as Win;
        win.setChrome({ titleTop: 40, zoomTop: 140, toolsTop: 260, rightInset: 8, zoomButton: 48, zoomHeight: 96, controlsRight: 227, fieldCheck: 1, moveTop: 140, movePanel: 0, fieldCover: 200, fontScale: 1 });
        return { label: win.__qcMap.getLayoutProperty("pin-label", "visibility"), padding: win.__qcMap.getPadding() };
      });
      expect(back.label).not.toBe("none");
      // VC51-02: the top padding clears the whole pin (radius 24 + gap 8) below the stack.
      expect(back.padding).toMatchObject({ left: 0, right: 0, top: 260 + 24 + 8, bottom: 240 });
    } finally {
      await page.close();
    }
  }, 60000);
});
