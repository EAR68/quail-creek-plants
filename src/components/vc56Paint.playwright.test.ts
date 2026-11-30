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

const pins: MapPinInput[] = [
  { id: "ocotillo", name: "Ocotillo", number: 1, latitude: 31.89368, longitude: -110.94342, color: "#2F5D3A", glyph: "🌵" },
];

type Posted = { type: string; reason?: string };
type Win = { __posts: Posted[]; __glContexts: number; mapHeartbeat: () => void; __qcCanvasAlphas: () => number[] | null };

describe("vc56 VC54-08: one WebGL context, and a dead canvas buffer is caught on screen terms", () => {
  let browser: Browser | null = null;
  let server: ReturnType<typeof createServer>;
  let origin = "";
  const html = buildMapHtml(pins);

  beforeAll(async () => {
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

  async function open(): Promise<Page> {
    const page = await browser!.newPage({ viewport: { width: 412, height: 915 } });
    await page.addInitScript(() => {
      const win = window as unknown as Win & { ReactNativeWebView: { postMessage: (text: string) => void } };
      win.__posts = [];
      win.__glContexts = 0;
      win.ReactNativeWebView = { postMessage: (text: string) => win.__posts.push(JSON.parse(text) as Posted) };
      const original = HTMLCanvasElement.prototype.getContext;
      const seen = new WeakSet<object>();
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
        const context = (original as unknown as (k: string, o?: unknown) => RenderingContext | null).call(this, kind, options);
        if (context && /webgl/.test(kind) && !seen.has(context)) {
          seen.add(context);
          win.__glContexts += 1;
        }
        return context;
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.goto(origin + "/", { waitUntil: "load" });
    await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "tiles-ready"), undefined, { timeout: 30000 });
    return page;
  }

  it("root cause: the page never makes a throw-away WebGL context before the map's own (the map's is the only one)", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open();
    try {
      expect(await page.evaluate(() => (window as unknown as Win).__glContexts)).toBe(1);
    } finally {
      await page.close();
    }
  }, 120000);

  it("a healthy map samples opaque on screen terms (drawImage of the canvas), so it is never 'repaired'", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open();
    try {
      const alphas = await page.evaluate(() => new Promise<number[] | null>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (t: string, f: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("render", () => resolve((window as unknown as Win).__qcCanvasAlphas()));
        map.triggerRepaint();
      }));
      expect(alphas).toEqual([255, 255, 255]);
      for (let i = 0; i < 3; i += 1) {
        await page.evaluate(() => (window as unknown as Win).mapHeartbeat());
        await page.waitForTimeout(1700);
      }
      const posts = await page.evaluate(() => (window as unknown as Win).__posts.map((entry) => entry.type));
      expect(posts).not.toContain("paint-repair");
      expect(posts).not.toContain("paint-stalled");
    } finally {
      await page.close();
    }
  }, 120000);

  it("a dead buffer (draws go nowhere, readPixels says nothing useful) is fixed by restoring the WebGL context in place: the canvas is opaque again and no rebuild is asked for", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open();
    try {
      await page.evaluate(() => {
        const map = (window as unknown as { __qcMap: { painter: { context: { gl: Record<string, unknown> } }; on: (t: string, f: () => void) => void } }).__qcMap;
        const gl = map.painter.context.gl;
        const saved: Record<string, unknown> = {};
        for (const name of ["clear", "drawArrays", "drawElements"]) {
          saved[name] = gl[name];
          gl[name] = () => undefined;
        }
        // A fresh context draws again (measured on the emulator), so the loss ends the fault.
        map.on("webglcontextlost", () => { for (const name of Object.keys(saved)) gl[name] = saved[name]; });
      });
      await page.evaluate(() => (window as unknown as Win).mapHeartbeat());
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-repair" && entry.reason === "context-restore"), undefined, { timeout: 5000 });
      await page.waitForTimeout(1500);
      const alphas = await page.evaluate(() => new Promise<number[] | null>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (t: string, f: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("render", () => resolve((window as unknown as Win).__qcCanvasAlphas()));
        map.triggerRepaint();
      }));
      expect(alphas).toEqual([255, 255, 255]);
      await page.evaluate(() => (window as unknown as Win).mapHeartbeat());
      await page.waitForTimeout(1800);
      const posts = await page.evaluate(() => (window as unknown as Win).__posts.map((entry) => entry.type));
      expect(posts).not.toContain("paint-stalled");
      expect(posts).not.toContain("webgl-lost");
    } finally {
      await page.close();
    }
  }, 120000);
});
