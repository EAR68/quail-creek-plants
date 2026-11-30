import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";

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

const LAT = 31.89368;
const LON = -110.94342;
/** Longitude offset for a distance east, in meters. */
const east = (meters: number) => LON + meters / (111_320 * Math.cos((LAT * Math.PI) / 180));
const base = { color: "#2F5D3A", glyph: "🌵", latitude: LAT };
const field = (pins: MapPinInput[]) => buildMapHtml(pins.map((pin) => ({ ...pin, chip: `${pin.name} ${pin.number}` })), { fieldCheck: true });

type Posted = { type: string; ids?: string[]; spots?: { id: string; number: number }[]; message?: string };
type Win = { __posts: Posted[]; __qcMap: any; setFieldCheck?: (on: boolean, calm: boolean) => void };

describe("Field check: tapping a group of pins (VC49-01)", () => {
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let browser: Browser | null = null;
  const pages: Record<string, string> = {
    // 4 m apart: they overlap even at max zoom, so the list is right.
    "/tight": field([
      { ...base, id: "mesquite", name: "Velvet Mesquite", number: 1, longitude: LON },
      { ...base, id: "lantana", name: "Lantana", number: 2, longitude: east(4) },
      { ...base, id: "far", name: "Ocotillo", number: 1, latitude: 31.8952, longitude: -110.9452 },
    ]),
    // 14 m apart: zooming in separates them.
    "/apart": field([
      { ...base, id: "mesquite", name: "Velvet Mesquite", number: 1, longitude: LON },
      { ...base, id: "lantana", name: "Lantana", number: 2, longitude: east(14) },
      { ...base, id: "far", name: "Ocotillo", number: 1, latitude: 31.8952, longitude: -110.9452 },
    ]),
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(pages[req.url ?? "/tight"] ?? pages["/tight"]);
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
  });

  async function open(path: string, zoom: number): Promise<Page> {
    if (!browser) throw new Error("no browser");
    const context = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
      win.__posts = [];
      win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
    });
    await page.goto(origin + path, { waitUntil: "load" });
    await page.waitForFunction(() => {
      const map = (window as unknown as Win).__qcMap;
      return Boolean(map && map.loaded() && map.getLayer("pin-body"));
    }, undefined, { timeout: 30000 });
    await page.evaluate(([z, lon, lat]) => {
      const win = window as unknown as Win;
      win.setFieldCheck?.(true, true);
      win.__qcMap.jumpTo({ center: [lon, lat], zoom: z });
    }, [zoom, east(5), LAT] as const);
    await page.waitForFunction(() => !(window as unknown as Win).__qcMap.isMoving() && (window as unknown as Win).__qcMap.areTilesLoaded(), undefined, { timeout: 15000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => { (window as unknown as Win).__posts = []; });
    return page;
  }

  async function screenPoint(page: Page, lon: number) {
    return page.evaluate(([x, y]) => {
      const map = (window as unknown as Win).__qcMap;
      const point = map.project([x, y]);
      const box = map.getContainer().getBoundingClientRect();
      return { x: point.x + box.left, y: point.y + box.top };
    }, [lon, LAT] as const);
  }

  const actions = (page: Page) =>
    page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "cluster" || entry.type === "select" || (entry.type === "log" && /pin-group|cluster-tap/.test(String(entry.message)))));

  it("pins that still overlap at max zoom post a list with each spot's plant and number", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/tight", 17);
    try {
      const point = await screenPoint(page, east(2));
      await page.touchscreen.tap(point.x, point.y);
      await page.waitForTimeout(800);
      const cluster = (await actions(page)).find((entry) => entry.type === "cluster");
      expect(cluster?.spots).toEqual(expect.arrayContaining([{ id: "mesquite", number: 1 }, { id: "lantana", number: 2 }]));
    } finally {
      await page.context().close();
    }
  }, 90000);

  it("pins that zooming can split zoom in instead", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/apart", 16.5);
    try {
      const before = await page.evaluate(() => (window as unknown as Win).__qcMap.getZoom());
      const point = await screenPoint(page, east(7));
      await page.touchscreen.tap(point.x, point.y);
      await page.waitForTimeout(1200);
      const after = await page.evaluate(() => (window as unknown as Win).__qcMap.getZoom());
      expect(after).toBeGreaterThan(before);
      expect((await actions(page)).some((entry) => entry.type === "cluster")).toBe(false);
    } finally {
      await page.context().close();
    }
  }, 90000);

  it("the first tap right after a group zoom is not ignored (it is not a repeat of the last tap)", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/apart", 16.5);
    try {
      const group = await screenPoint(page, east(7));
      await page.touchscreen.tap(group.x, group.y);
      await page.waitForFunction(() => !(window as unknown as Win).__qcMap.isMoving(), undefined, { timeout: 5000 });
      await page.waitForTimeout(150);
      await page.evaluate(() => { (window as unknown as Win).__posts = []; });
      const pin = await screenPoint(page, LON);
      await page.touchscreen.tap(pin.x, pin.y);
      await page.waitForTimeout(600);
      const done = await actions(page);
      expect(done.find((entry) => entry.type === "select")).toMatchObject({ id: "mesquite" });
    } finally {
      await page.context().close();
    }
  }, 90000);
});
