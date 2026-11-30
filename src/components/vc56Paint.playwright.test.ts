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

  async function open(deadUntilRealloc = false): Promise<Page> {
    const page = await browser!.newPage({ viewport: { width: 412, height: 915 } });
    if (deadUntilRealloc) {
      // What the emulator showed on fresh-install cold starts (vc56 CDP): the map's first
      // drawing buffer never reaches the screen, and changing the canvas size (a new
      // buffer) paints at once. Draws go nowhere until the canvas is resized.
      await page.addInitScript(() => {
        const win = window as unknown as { __deadCanvases: WeakSet<HTMLCanvasElement>; __reallocs: number };
        win.__deadCanvases = new WeakSet();
        win.__reallocs = 0;
        const proto = HTMLCanvasElement.prototype;
        for (const key of ["width", "height"] as const) {
          const desc = Object.getOwnPropertyDescriptor(proto, key)!;
          Object.defineProperty(proto, key, {
            configurable: true,
            get(this: HTMLCanvasElement) { return desc.get!.call(this); },
            set(this: HTMLCanvasElement, value: number) {
              if (win.__deadCanvases.has(this) && value !== desc.get!.call(this)) {
                win.__deadCanvases.delete(this);
                win.__reallocs += 1;
              }
              desc.set!.call(this, value);
            },
          });
        }
        const getContext = proto.getContext;
        proto.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
          const context = (getContext as unknown as (k: string, o?: unknown) => WebGLRenderingContext | null).call(this, kind, options);
          if (context && /webgl/.test(kind) && !(context as unknown as { __wrapped?: boolean }).__wrapped) {
            (context as unknown as { __wrapped?: boolean }).__wrapped = true;
            win.__deadCanvases.add(this);
            const canvas = this;
            for (const name of ["clear", "drawArrays", "drawElements"] as const) {
              const real = (context as unknown as Record<string, (...args: unknown[]) => unknown>)[name].bind(context);
              (context as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => (win.__deadCanvases.has(canvas) ? undefined : real(...args));
            }
          }
          return context;
        } as typeof proto.getContext;
      });
    }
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

  it("cold-start dead buffer (vc56 emulator): caught at map load without waiting for a heartbeat, cured in place by a new drawing buffer (canvas resize), no context loss, no reload", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open(true);
    try {
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-repair"), undefined, { timeout: 5000 });
      await page.waitForTimeout(2500);
      const alphas = await page.evaluate(() => new Promise<number[] | null>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (t: string, f: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("render", () => resolve((window as unknown as Win).__qcCanvasAlphas()));
        map.triggerRepaint();
      }));
      expect(alphas).toEqual([255, 255, 255]);
      const posts = await page.evaluate(() => (window as unknown as Win).__posts);
      expect(posts.filter((entry) => entry.type === "paint-repair").map((entry) => entry.reason)).toEqual(["buffer-realloc"]);
      expect(posts.map((entry) => entry.type)).not.toContain("paint-stalled");
      expect(posts.map((entry) => entry.type)).not.toContain("webgl-lost");
      expect(await page.evaluate(() => (window as unknown as { __reallocs: number }).__reallocs)).toBeGreaterThanOrEqual(1);
      const size = await page.evaluate(() => {
        const canvas = (window as unknown as { __qcMap: { getCanvas: () => HTMLCanvasElement } }).__qcMap.getCanvas();
        return { w: canvas.width, client: Math.round(canvas.clientWidth * devicePixelRatio) };
      });
      expect(size.w).toBe(size.client);
    } finally {
      await page.close();
    }
  }, 120000);

  it("a buffer that stays dead after the new buffer: exactly one in-place repair, then exactly one rebuild request; never reported as a lost GPU process", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await open();
    try {
      await page.evaluate(() => {
        const gl = (window as unknown as { __qcMap: { painter: { context: { gl: Record<string, unknown> } } } }).__qcMap.painter.context.gl;
        for (const name of ["clear", "drawArrays", "drawElements"]) gl[name] = () => undefined;
      });
      const alphas = await page.evaluate(() => new Promise<number[] | null>((resolve) => {
        const map = (window as unknown as { __qcMap: { once: (t: string, f: () => void) => void; triggerRepaint: () => void } }).__qcMap;
        map.once("render", () => resolve((window as unknown as Win).__qcCanvasAlphas()));
        map.triggerRepaint();
      }));
      expect(alphas).toEqual([0, 0, 0]);
      await page.evaluate(() => (window as unknown as Win).mapHeartbeat());
      await page.waitForFunction(() => (window as unknown as Win).__posts.some((entry) => entry.type === "paint-repair" && entry.reason === "buffer-realloc"), undefined, { timeout: 5000 });
      for (let i = 0; i < 3; i += 1) {
        await page.waitForTimeout(1700);
        await page.evaluate(() => (window as unknown as Win).mapHeartbeat());
      }
      await page.waitForTimeout(1700);
      const posts = await page.evaluate(() => (window as unknown as Win).__posts.map((entry) => entry.type));
      expect(posts.filter((type) => type === "paint-repair")).toHaveLength(1);
      expect(posts.filter((type) => type === "paint-stalled")).toHaveLength(1);
      expect(posts).not.toContain("webgl-lost");
    } finally {
      await page.close();
    }
  }, 120000);
});

describe("vc56 nice-to-have: the closed (i) attribution is one clean 48dp circle", () => {
  let browser: Browser | null = null;
  let server: ReturnType<typeof createServer>;
  let origin = "";
  beforeAll(async () => {
    const field = buildMapHtml(pins, { fieldCheck: true });
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(field);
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

  it("in Field check (narrow screen, compact attribution) only the 48dp button draws a circle", async (ctx) => {
    if (!browser) return ctx.skip();
    const page = await browser.newPage({ viewport: { width: 411, height: 707 } });
    try {
      await page.goto(origin + "/", { waitUntil: "load" });
      await page.waitForSelector(".maplibregl-ctrl-attrib.maplibregl-compact", { timeout: 30000 });
      // As the app does in Field check: the chrome puts the credits behind the (i), closed.
      await page.evaluate(() => (window as unknown as { setChrome: (c: unknown) => void }).setChrome({
        titleTop: 12, zoomTop: 185, rightInset: 8, zoomButton: 48, fontScale: 2, toolsTop: 300, sheetHeight: 0, fieldCheck: 1,
      }));
      await page.waitForTimeout(200);
      const m = await page.evaluate(() => {
        const box = document.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact") as HTMLElement;
        const button = box.querySelector(".maplibregl-ctrl-attrib-button") as HTMLElement;
        const cs = getComputedStyle(box);
        const bs = getComputedStyle(button);
        const r = button.getBoundingClientRect();
        return { boxBg: cs.backgroundColor, boxShadow: cs.boxShadow, buttonBg: bs.backgroundColor, w: r.width, h: r.height, radius: bs.borderRadius };
      });
      expect(m.boxBg).toBe("rgba(0, 0, 0, 0)");
      expect(m.boxShadow).toBe("none");
      expect(m.buttonBg).toBe("rgb(255, 255, 255)");
      expect(m.w).toBe(48);
      expect(m.h).toBe(48);
      expect(m.radius).toBe("24px");
    } finally {
      await page.close();
    }
  }, 120000);
});
