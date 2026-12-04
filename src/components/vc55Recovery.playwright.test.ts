import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { TILE_ERROR_RETRY_MS } from "@/components/mapPageScript";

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
  { id: "lantana", name: "Lantana", number: 1, latitude: 31.8933, longitude: -110.944, color: "#2F5D3A", glyph: "🌸" },
];

type Posted = { type: string; name?: string; message?: string; reason?: string; gesture?: boolean };
type Win = { __posts: Posted[] };
// The basemap TileJSON only. The live style requests /planet (optional query).
// A dated build is /planet/20261122_124456_pt, also with an optional query.
// Not the style document (…/styles/liberty) and not a tile (…/{z}/{x}/{y}.pbf).
const TILEJSON = /tiles\.openfreemap\.org\/[a-z_]*planet(?:\/\d{8}_\d{6}_[a-z0-9]+)?(?:\.json)?\/?(?:\?[^#]*)?$/;

describe("VC54-05 TileJSON interception", () => {
  const hit = [
    "https://tiles.openfreemap.org/planet",
    "https://tiles.openfreemap.org/planet/",
    "https://tiles.openfreemap.org/planet?v=1",
    "https://tiles.openfreemap.org/openmaptiles_planet",
    "https://tiles.openfreemap.org/planet/20261122_124456_pt",
    "https://tiles.openfreemap.org/planet/20261122_124456_pt.json",
    "https://tiles.openfreemap.org/planet/20261122_124456_pt?cache=1",
  ];
  const miss = [
    "https://tiles.openfreemap.org/styles/liberty",
    "https://tiles.openfreemap.org/styles/liberty?x=1",
    "https://tiles.openfreemap.org/planet/20261122_124456_pt/14/3001/4002.pbf",
    "https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf",
    "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf",
    "https://tiles.openfreemap.org/natural_earth/ne2sr/0/0/0.png",
  ];

  it("matches the live TileJSON, including a dated planet path and a query, and not the style or a tile", () => {
    for (const url of hit) expect(TILEJSON.test(url), url).toBe(true);
    for (const url of miss) expect(TILEJSON.test(url), url).toBe(false);
  }, 10_000);
});

describe("vc55 map recovery (QA vc54)", () => {
  let browser: Browser | null = null;
  let server: ReturnType<typeof createServer>;
  let origin = "";
  const html = buildMapHtml(pins);
  const fieldHtml = buildMapHtml(pins, { fieldCheck: true });

  beforeAll(async () => {
    server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(String(req.url ?? "").startsWith("/field") ? fieldHtml : html);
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
    const page = await browser!.newPage({ viewport: { width: 412, height: 915 } });
    await page.addInitScript(() => {
      const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
      win.__posts = [];
      win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
    });
    return page;
  }

  it("VC54-05: a page built during a hang whose TileJSON request failed asks for it again once the network is back, and the basemap draws", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/field");
    try {
      // The hang: the TileJSON request is held past the style-ready grace, then fails
      // (the dropped connection finally errors). Tiles never get a URL.
      let hang = true;
      await page.route(TILEJSON, async (route) => {
        if (!hang) return route.continue();
        await new Promise((resolve) => setTimeout(resolve, 6000));
        return route.abort("failed");
      });
      await page.goto(origin + "/field", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "map-loaded"), undefined, { timeout: 15000 });
      await page.waitForTimeout(3000);
      const lost = await page.evaluate(() => {
        const source = (window as unknown as { __qcMap: { getSource: (id: string) => { loaded: () => boolean; tiles?: string[] } } }).__qcMap.getSource("openmaptiles");
        return { loaded: source.loaded(), tiles: source.tiles ?? null };
      });
      expect(lost).toEqual({ loaded: false, tiles: null });
      // The network comes back on the same interface: no "online" event, no app call.
      hang = false;
      await page.waitForFunction(() => {
        const map = (window as unknown as { __qcMap: { getSource: (id: string) => { loaded: () => boolean; tiles?: string[] }; areTilesLoaded: () => boolean } }).__qcMap;
        const source = map.getSource("openmaptiles");
        return source.loaded() && Array.isArray(source.tiles) && source.tiles.length > 0 && map.areTilesLoaded();
      }, undefined, { timeout: TILE_ERROR_RETRY_MS * 3 + 15000 });
      await page.waitForFunction(() => {
        const posts = (window as unknown as Win).__posts;
        const last = posts.filter((entry) => entry.type === "tiles-ready" || entry.type === "tiles-incomplete").pop();
        return last?.type === "tiles-ready";
      }, undefined, { timeout: 15000 });
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC54-05: while the basemap has no TileJSON the page never says its tiles are in", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.route(TILEJSON, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 6000));
        return route.abort("failed");
      });
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "map-loaded"), undefined, { timeout: 15000 });
      await page.waitForTimeout(TILE_ERROR_RETRY_MS + 6000);
      const posts = await page.evaluate(() => (window as unknown as Win).__posts.map((entry) => entry.type));
      expect(posts).not.toContain("tiles-ready");
      expect(posts).toContain("tiles-incomplete");
    } finally {
      await page.close();
    }
  }, 120000);
  it("VC54-04: once the user has panned, the banner coming and going never snaps the resident map back home", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "ready"), undefined, { timeout: 30000 });
      const base = { titleTop: 40, zoomTop: 140, toolsTop: 260, rightInset: 8, zoomButton: 48, zoomHeight: 96, controlsRight: 227, sheetHeight: 0, fontScale: 2 };
      await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), base);
      await page.waitForTimeout(500);
      // A real drag on the map (gesture), well away from the pins.
      await page.mouse.move(200, 500);
      await page.mouse.down();
      for (let step = 1; step <= 10; step += 1) await page.mouse.move(200 - step * 12, 500 - step * 20);
      await page.mouse.up();
      await page.waitForTimeout(800);
      const read = () => page.evaluate(() => {
        const map = (window as unknown as { __qcMap: { getCenter: () => { lng: number; lat: number }; getZoom: () => number } }).__qcMap;
        const c = map.getCenter();
        return { lng: c.lng, lat: c.lat, zoom: map.getZoom() };
      });
      const panned = await read();
      const before = await page.evaluate(() => (window as unknown as Win).__posts.length);
      // "Part of the map didn't load" shows (the controls move down), then clears.
      await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), { ...base, titleTop: 300, zoomTop: 400, toolsTop: 520 });
      await page.waitForTimeout(600);
      const withBanner = await read();
      await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), base);
      await page.waitForTimeout(600);
      const after = await read();
      const refits = await page.evaluate((from) => (window as unknown as Win).__posts.slice(from).filter((entry) => entry.type === "log" && /camera initial/.test(String(entry.message))).length, before);
      expect(refits).toBe(0);
      for (const view of [withBanner, after]) {
        expect(view.zoom).toBeCloseTo(panned.zoom, 3);
        expect(Math.abs(view.lng - panned.lng)).toBeLessThan(0.002);
        expect(Math.abs(view.lat - panned.lat)).toBeLessThan(0.002);
      }
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC54-04: before the user touches the map, a chrome change still frames all the pins (unchanged)", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "ready"), undefined, { timeout: 30000 });
      const base = { titleTop: 40, zoomTop: 140, toolsTop: 260, rightInset: 8, zoomButton: 48, zoomHeight: 96, controlsRight: 227, sheetHeight: 0, fontScale: 1 };
      await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), base);
      const before = await page.evaluate(() => (window as unknown as Win).__posts.length);
      await page.evaluate((chrome) => (window as unknown as { setChrome: (c: unknown) => void }).setChrome(chrome), { ...base, titleTop: 300, zoomTop: 400, toolsTop: 520 });
      await page.waitForTimeout(400);
      const refits = await page.evaluate((from) => (window as unknown as Win).__posts.slice(from).filter((entry) => entry.type === "log" && /camera initial/.test(String(entry.message))).length, before);
      expect(refits).toBeGreaterThan(0);
    } finally {
      await page.close();
    }
  }, 120000);
  it("VC54-08: a map that stops drawing frames (no render after a repaint request) says so, so the app can rebuild the page", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
      // Healthy: two checks, no complaint.
      for (let i = 0; i < 2; i += 1) {
        await page.evaluate(() => (window as unknown as { mapHeartbeat: () => void }).mapHeartbeat());
        await page.waitForTimeout(1200);
      }
      expect(await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "paint-stalled").length)).toBe(0);
      // The WebView stops giving the page animation frames: MapLibre never draws again.
      await page.evaluate(() => {
        (window as unknown as { requestAnimationFrame: (fn: FrameRequestCallback) => number }).requestAnimationFrame = () => 0;
      });
      await page.evaluate(() => (window as unknown as { mapHeartbeat: () => void }).mapHeartbeat());
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-stalled"), undefined, { timeout: 5000 });
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC54-08: a canvas whose buffer stays empty (draws go nowhere) gets a new canvas buffer in place, then is rebuilt if that fails", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
      // QA's failure: MapLibre draws every frame but nothing reaches the canvas. Every draw is a no-op, and stays one.
      await page.evaluate(() => {
        const gl = (window as unknown as { __qcMap: { painter: { context: { gl: Record<string, unknown> } } } }).__qcMap.painter.context.gl;
        for (const name of ["clear", "drawArrays", "drawElements"]) gl[name] = () => undefined;
      });
      await page.evaluate(() => (window as unknown as { mapHeartbeat: () => void }).mapHeartbeat());
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-repair"), undefined, { timeout: 5000 });
      // The in-place repair is not reported as a lost GPU process.
      expect(await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "webgl-lost").length)).toBe(0);
      await page.waitForTimeout(1500);
      await page.evaluate(() => (window as unknown as { mapHeartbeat: () => void }).mapHeartbeat());
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-stalled" && entry.reason === "blank-frame"), undefined, { timeout: 5000 });
      expect(await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "paint-repair").length)).toBe(1);
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC54-08: a healthy idle map is checked only a few times, not repainted every heartbeat", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open("/");
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
      await page.evaluate(() => {
        const win = window as unknown as { __renders: number; __qcMap: { on: (type: string, fn: () => void) => void } };
        win.__renders = 0;
        win.__qcMap.on("render", () => { win.__renders += 1; });
      });
      const beat = async (times: number) => {
        for (let i = 0; i < times; i += 1) {
          await page.evaluate(() => (window as unknown as { mapHeartbeat: () => void }).mapHeartbeat());
          await page.waitForTimeout(1700);
        }
      };
      // The start-up checks (three) use a frame each.
      await beat(3);
      const first = await page.evaluate(() => (window as unknown as { __renders: number }).__renders);
      expect(first).toBeGreaterThan(0);
      // After that, heartbeats on an idle map draw nothing.
      await beat(4);
      const later = await page.evaluate(() => (window as unknown as { __renders: number }).__renders);
      expect(later - first).toBe(0);
      expect(await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "paint-stalled").length)).toBe(0);
    } finally {
      await page.close();
    }
  }, 120000);
  it("VC54-02: in the move strip at 2x the attribution (i) button clears Zoom out", async (ctx) => {
    if (!browser) return ctx.skip();
    // QA's emulator: 411 x 731 dp, less the 24 dp status bar for the page. At 2x the
    // strip ends at 322 and the zoom column (two 50 dp buttons) starts at 185.
    const page = await browser.newPage({ viewport: { width: 411, height: 707 } });
    try {
      await page.addInitScript(() => {
        const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
        win.__posts = [];
        win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
      });
      await page.goto(origin + "/field", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "ready"), undefined, { timeout: 30000 });
      const rects = await page.evaluate(() => {
        const win = window as unknown as { setFieldCheck: (a: boolean, b: boolean) => void; setChrome: (c: unknown) => void };
        win.setFieldCheck(true, true);
        win.setChrome({ titleTop: 96, zoomTop: 185, toolsTop: 260, rightInset: 8, zoomButton: 50, zoomHeight: 100, controlsRight: 227, fieldCheck: 1, moveTop: 64, movePanel: 385, fieldCover: 385, fontScale: 2 });
        const box = (selector: string) => {
          const node = document.querySelector(selector);
          const r = node ? node.getBoundingClientRect() : null;
          return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
        };
        const corner = document.querySelector(".maplibregl-ctrl-bottom-right") as HTMLElement | null;
        return { style: corner ? corner.style.cssText : "", stripBottom: box(".maplibregl-map")!.bottom - 385, attrib: box(".maplibregl-ctrl-attrib-button"), zoom: box(".maplibregl-ctrl-top-right .maplibregl-ctrl-group") ?? box(".maplibregl-ctrl-top-right") };
      });
      expect(rects.attrib).not.toBeNull();
      expect(rects.zoom).not.toBeNull();
      const a = rects.attrib!;
      const z = rects.zoom!;
      const overlap = a.left < z.right && z.left < a.right && a.top < z.bottom && z.top < a.bottom;
      expect(overlap, JSON.stringify(rects)).toBe(false);
      // Still above the move panel, inside the strip.
      expect(a.bottom, JSON.stringify(rects)).toBeLessThanOrEqual(rects.stripBottom);
    } finally {
      await page.close();
    }
  }, 120000);
});
