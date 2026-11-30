import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { TILE_STALL_MS } from "@/components/mapPageScript";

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

type Posted = { type: string; name?: string; message?: string };
type Win = { __posts: Posted[]; __qcMap?: { getLayer: (id: string) => unknown } };

describe("VC49-05: a connection that hangs (silent drop) during the first load", () => {
  let server: ReturnType<typeof createServer>;
  let origin = "";
  let browser: Browser | null = null;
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

  it("still draws the pins, says part of the map didn't load, and does not sit blank", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
    try {
      await page.addInitScript(() => {
        const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
        win.__posts = [];
        win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
      });
      // Every vector tile request hangs: no answer, no error (iptables DROP).
      await page.route(/\.pbf(\?|$)/, () => new Promise(() => undefined));
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "map-loaded"), undefined, { timeout: 8000 });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "ready"), undefined, { timeout: 8000 });
      const drawn = await page.evaluate(() => ({ layer: Boolean((window as unknown as Win).__qcMap?.getLayer("pin-body")), posts: (window as unknown as Win).__posts }));
      expect(drawn.layer, JSON.stringify(drawn.posts).slice(0, 3000)).toBe(true);
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"), undefined, { timeout: TILE_STALL_MS + 8000 });
    } finally {
      await page.close();
    }
  }, 90000);

  it("VC50-03: a fresh page says its tiles are in once they load, so an old banner clears", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
    try {
      await page.addInitScript(() => {
        const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
        win.__posts = [];
        win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
      });
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
      expect(await page.evaluate(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"))).toBe(false);
    } finally {
      await page.close();
    }
  }, 90000);

  async function openPage(path = "/") {
    const page = await browser!.newPage({ viewport: { width: 412, height: 915 } });
    await page.addInitScript(() => {
      const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
      win.__posts = [];
      win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
    });
    await page.goto(origin + path, { waitUntil: "load" });
    await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
    return page;
  }

  it("VC50-02 recheck: pin redraws while online (the old loop) don't raise a false banner", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage();
    try {
      await page.evaluate(() => {
        const win = window as unknown as Win & { setFieldCheck?: (a: boolean, b: boolean) => void; setFieldMarks?: (m: unknown[]) => void };
        win.setFieldCheck?.(true, true);
        let flip = false;
        // About 80 redraws a second, as QA traced in vc50.
        setInterval(() => {
          flip = !flip;
          win.setFieldMarks?.([{ id: "ocotillo", number: 1, checked: flip, waiting: false }]);
        }, 12);
      });
      await page.waitForTimeout(TILE_STALL_MS + 4000);
      expect(await page.evaluate(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"))).toBe(false);
    } finally {
      await page.close();
    }
  }, 90000);

  it("VC49-05 recheck: tiles that hang after a pan to an uncached area raise the banner, and it clears when they load", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage();
    try {
      let hang = true;
      const held: (() => Promise<void>)[] = [];
      await page.route(/\.pbf(\?|$)/, (route) => {
        if (!hang) return route.continue();
        held.push(() => route.continue().catch(() => undefined));
        return undefined;
      });
      // Somewhere this page has never loaded, so nothing comes from the cache.
      await page.evaluate(() => (window as unknown as Win & { __qcMap: { jumpTo: (c: unknown) => void } }).__qcMap.jumpTo({ center: [-110.80, 32.05], zoom: 14.3 }));
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"), undefined, { timeout: TILE_STALL_MS + 8000 });
      hang = false;
      await page.evaluate(() => { (window as unknown as Win).__posts = []; });
      await Promise.all(held.map((go) => go()));
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC51-04: tiles that errored during the hang are asked for again on recovery, and tiles-ready waits for them", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage();
    try {
      let hang = true;
      const held: { url: string; fail: () => Promise<void> }[] = [];
      const asked: string[] = [];
      await page.route(/\.pbf(\?|$)/, (route) => {
        asked.push(route.request().url());
        if (!hang) return route.continue();
        held.push({ url: route.request().url(), fail: () => route.abort("connectionrefused").catch(() => undefined) });
        return undefined;
      });
      await page.evaluate(() => (window as unknown as Win & { __qcMap: { jumpTo: (c: unknown) => void } }).__qcMap.jumpTo({ center: [-111.71, 32.52], zoom: 14.5 }));
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"), undefined, { timeout: TILE_STALL_MS + 8000 });
      // The DROP is lifted: the held requests fail (as on device), and the network is back.
      hang = false;
      await page.evaluate(() => {
        const win = window as unknown as Win & { __erroredAtReady?: number[]; ReactNativeWebView: { postMessage: (text: string) => void } };
        win.__posts = [];
        win.__erroredAtReady = [];
        const original = win.ReactNativeWebView.postMessage;
        win.ReactNativeWebView.postMessage = (text: string) => {
          const message = JSON.parse(text) as Posted;
          if (message.type === "tiles-ready") {
            const caches = (win.__qcMap as unknown as { style: { sourceCaches: Record<string, { _tiles: Record<string, { state: string }> }> } }).style.sourceCaches;
            let errored = 0;
            for (const id of Object.keys(caches)) for (const key of Object.keys(caches[id]._tiles)) if (caches[id]._tiles[key].state === "errored") errored += 1;
            win.__erroredAtReady!.push(errored);
          }
          original(text);
        };
      });
      const failedUrls = held.map((entry) => entry.url);
      expect(failedUrls.length).toBeGreaterThan(0);
      await Promise.all(held.map((entry) => entry.fail()));
      const before = asked.length;
      // No pan, no zoom: the page itself must re-request the errored tiles.
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 45000 });
      const state = await page.evaluate(() => {
        const win = window as unknown as Win & { __erroredAtReady?: number[] };
        const caches = (win.__qcMap as unknown as { style: { sourceCaches: Record<string, { _tiles: Record<string, { state: string }> }> } }).style.sourceCaches;
        let errored = 0;
        for (const id of Object.keys(caches)) for (const key of Object.keys(caches[id]._tiles)) if (caches[id]._tiles[key].state === "errored") errored += 1;
        return { errored, atReady: win.__erroredAtReady ?? [] };
      });
      const again = asked.slice(before);
      expect(failedUrls.some((url) => again.includes(url)), JSON.stringify({ failedUrls, again }).slice(0, 2000)).toBe(true);
      expect(state.atReady.every((count) => count === 0), JSON.stringify(state)).toBe(true);
      expect(state.errored).toBe(0);
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC52-02: on reconnect retryTiles(true) asks again for tiles still hung, so the banner can clear at once", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage();
    try {
      let hang = true;
      const asked: string[] = [];
      const hungUrls: string[] = [];
      await page.route(/\.pbf(\?|$)/, (route) => {
        asked.push(route.request().url());
        if (!hang) return route.continue();
        // Held for good, the way a dropped connection holds them for ~50 s.
        hungUrls.push(route.request().url());
        return undefined;
      });
      await page.evaluate(() => (window as unknown as Win & { __qcMap: { jumpTo: (c: unknown) => void } }).__qcMap.jumpTo({ center: [-111.30, 32.30], zoom: 14.4 }));
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-incomplete"), undefined, { timeout: TILE_STALL_MS + 8000 });
      hang = false;
      await page.evaluate(() => { (window as unknown as Win).__posts = []; });
      const before = asked.length;
      // What the app does when the connection comes back.
      await page.evaluate(() => (window as unknown as { retryTiles: (stuck?: boolean) => void }).retryTiles(true));
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 12000 });
      const again = asked.slice(before);
      expect(hungUrls.some((url) => again.includes(url))).toBe(true);
    } finally {
      await page.close();
    }
  }, 120000);

  it("VC52-03: going offline on a fully loaded map says nothing about missing tiles", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage();
    try {
      // Deterministic (QA saw one failure): go offline only once the map is idle, every
      // tile and glyph range in, nothing moving. tiles-ready can come before a late fit.
      await page.evaluate(() => new Promise<void>((resolve) => {
        const map = (window as unknown as { __qcMap: { loaded: () => boolean; areTilesLoaded: () => boolean; isMoving: () => boolean; once: (type: string, fn: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        if (map.loaded() && map.areTilesLoaded() && !map.isMoving()) return resolve();
        map.once("idle", () => resolve());
        map.triggerRepaint();
      }));
      await page.waitForTimeout(500);
      await page.evaluate(() => { (window as unknown as Win).__posts = []; });
      await page.context().setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event("offline")));
      await page.waitForTimeout(3000);
      const posts = await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "tiles-incomplete"));
      const logs = await page.evaluate(() => (window as unknown as Win).__posts.filter((entry) => entry.type === "log"));
      expect(posts, JSON.stringify(logs).slice(0, 1500)).toEqual([]);
    } finally {
      await page.context().setOffline(false);
      await page.close();
    }
  }, 60000);

  it("VC53-03 on the phone: marks sent before the plants source exists still draw once it does", async (ctx) => {
    if (!browser) return ctx.skip();
    // The app posts the marks as soon as the page says "ready", which can come before
    // the style is parsed and the plants source added. Those marks must not be lost.
    const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
    try {
      await page.addInitScript(() => {
        const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void }; setFieldMarks?: (m: unknown[]) => void };
        win.__posts = [];
        win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
        document.addEventListener("DOMContentLoaded", () => {
          win.setFieldMarks?.([{ id: "ocotillo", number: 1, checked: true, waiting: false }]);
        });
      });
      await page.goto(origin + "/field", { waitUntil: "load" });
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
      await page.evaluate(() => {
        const win = window as unknown as { setFieldCheck?: (a: boolean, b: boolean) => void; __qcMap: { jumpTo: (c: unknown) => void } };
        win.setFieldCheck?.(true, true);
        win.__qcMap.jumpTo({ center: [-110.94371, 31.89349], zoom: 18.2 });
      });
      await page.evaluate(() => new Promise<void>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (type: string, fn: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("idle", () => resolve());
        map.triggerRepaint();
      }));
      // Poll: the pins are drawn a frame or two after idle on a loaded box.
      const readChecked = () => page.evaluate(() => {
        const map = (window as unknown as { __qcMap: { queryRenderedFeatures: (o: unknown) => { properties: { id: string; checked: number } }[] } }).__qcMap;
        return map.queryRenderedFeatures({ layers: ["pin-body"] }).filter((feature) => feature.properties.checked === 1).map((feature) => feature.properties.id);
      });
      let checked: string[] = [];
      for (let attempt = 0; attempt < 20 && checked.length === 0; attempt += 1) {
        await page.waitForTimeout(250);
        checked = await readChecked();
      }
      expect(checked).toEqual(["ocotillo"]);
    } finally {
      await page.close();
    }
  }, 60000);

  it("VC53-03: zoomed in on spots checked today or waiting to save, every pin stays drawn and no font request 404s", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await openPage("/field");
    try {
      const fonts: string[] = [];
      const glyphs: string[] = [];
      page.on("request", (request) => {
        const match = /\/fonts\/([^/]+)\//.exec(request.url());
        if (match) fonts.push(decodeURIComponent(match[1]));
      });
      page.on("response", (response) => {
        const match = /\/fonts\/([^/]+)\/(\d+-\d+)\.pbf/.exec(response.url());
        if (match) glyphs.push(`${decodeURIComponent(match[1])}/${match[2]} ${response.status()}`);
      });
      await page.evaluate(() => {
        const win = window as unknown as Win & { setFieldCheck?: (a: boolean, b: boolean) => void; setFieldMarks?: (m: unknown[]) => void; __qcMap: { jumpTo: (c: unknown) => void } };
        win.setFieldCheck?.(true, true);
        // As the app does after a check or a queued move: the marks arrive on the open page,
        // and then Eric zooms in. Placing the labels at the new zoom must keep the marks.
        win.setFieldMarks?.([
          { id: "ocotillo", number: 1, checked: true, waiting: false },
          { id: "lantana", number: 1, checked: false, waiting: true },
        ]);
        win.__qcMap.jumpTo({ center: [-110.94371, 31.89349], zoom: 18.2 });
      });
      await page.evaluate(() => new Promise<void>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (type: string, fn: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("idle", () => resolve());
        map.triggerRepaint();
      }));
      await page.waitForTimeout(1500);
      const state = await page.evaluate(() => {
        const win = window as unknown as { __qcErroredTiles: () => number; __qcMap: { queryRenderedFeatures: (o: unknown) => { properties: { id: string } }[] } };
        return {
          errored: win.__qcErroredTiles(),
          pins: [...new Set(win.__qcMap.queryRenderedFeatures({ layers: ["pin-body"] }).map((feature) => feature.properties.id))].sort(),
          // Marks still on the drawn pins after the zoom placed the labels again.
          checked: win.__qcMap.queryRenderedFeatures({ layers: ["pin-body"] }).filter((feature) => (feature.properties as unknown as { checked: number }).checked === 1).map((feature) => feature.properties.id),
          waiting: win.__qcMap.queryRenderedFeatures({ layers: ["pin-wait-badge"] }).map((feature) => feature.properties.id),
          // Symbols that ignore placement are not queryable; check what they need instead.
          clock: (win.__qcMap as unknown as { hasImage: (name: string) => boolean }).hasImage("wait-clock"),
        };
      });
      const served = ["Noto Sans Regular", "Noto Sans Bold", "Noto Sans Italic"];
      expect(fonts.filter((stack) => !stack.split(",").every((name) => served.includes(name)))).toEqual([]);
      expect(state.errored).toBe(0);
      expect(state.pins).toEqual(["lantana", "ocotillo"]);
      // The marks survive the zoom (they were wiped when the labels were placed again),
      // the ✓ comes from the served Noto Sans Bold range, and the clock is an image.
      expect(state.checked).toEqual(["ocotillo"]);
      expect(state.waiting).toEqual(["lantana"]);
      expect(glyphs).toContain("Noto Sans Bold/9984-10239 200");
      expect(state.clock).toBe(true);
    } finally {
      await page.close();
    }
  }, 90000);
});
