import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { plants } from "@/data/catalog";
import { buildMapHtml } from "@/components/mapHtml";
import { categoryGlyph, theme } from "@/theme/theme";

const GL_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--enable-unsafe-swiftshader",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

type CameraSnap = { lng: number; lat: number; zoom: number };

async function launchBrowser(): Promise<Browser | null> {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter((path): path is string => typeof path === "string" && existsSync(path));
  try {
    return await chromium.launch({ headless: true, args: GL_ARGS });
  } catch {
    // The bundled Playwright browser is optional.
  }
  for (const executablePath of candidates) {
    try {
      return await chromium.launch({ executablePath, headless: true, args: GL_ARGS });
    } catch {
      // Try the next installed browser.
    }
  }
  return null;
}

describe("round 15 map blockers", () => {
  let server: ReturnType<typeof createServer>;
  let url = "";
  let browser: Browser | null = null;

  beforeAll(async () => {
    const garden = plants.flatMap((plant) =>
      plant.locations.map((spot, index) => ({
        id: plant.id,
        name: plant.commonName,
        number: index + 1,
        latitude: spot.latitude,
        longitude: spot.longitude,
        color: theme.colors.saguaro,
        glyph: categoryGlyph[plant.category ?? ""] ?? "🌿",
      })),
    );
    const html = buildMapHtml(garden);
    server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no test server");
    url = `http://127.0.0.1:${address.port}/`;
    browser = await launchBrowser();
  }, 30000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve, reject) => {
      if (!server) resolve();
      else server.close((err) => (err ? reject(err) : resolve()));
    });
  }, 30_000);

  async function openMap(viewport: { width: number; height: number }): Promise<Page> {
    if (!browser) throw new Error("no browser");
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("pin-body") && map.getLayer("pin-label"));
      },
      undefined,
      { timeout: 30000 },
    );
    return page;
  }

  it("R15-03 Close restores the pre-tap center and zoom", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const page = await openMap({ width: 390, height: 844 });
    try {
      const result = await page.evaluate(async () => {
        const win = window as unknown as {
          setChrome: (chrome: Record<string, number>) => void;
          setSelected: (id: string | null) => void;
          __qcMap: {
            once: (event: string, fn: () => void) => void;
            jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
            getCenter: () => { lng: number; lat: number };
            getZoom: () => number;
            project: (lngLat: [number, number]) => { x: number; y: number };
            queryRenderedFeatures: (options: { layers: string[] }) => {
              properties?: { point_count?: number; id?: string; name?: string };
              geometry?: { coordinates?: [number, number] };
              layer?: { id?: string };
            }[];
          };
        };
        const map = win.__qcMap;
        const settle = (move: () => void) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 2500);
            map.once("idle", () => {
              clearTimeout(timer);
              resolve();
            });
            move();
          });
        await settle(() => map.jumpTo({ center: [-110.9432, 31.8937], zoom: 17.2 }));
        const clusters = map.queryRenderedFeatures({ layers: ["clusters"] });
        const counts = clusters.map((feature) => feature.properties?.point_count ?? 0);
        // The old three-plant group is now Ocotillo, Red Bird, Fishhook Barrel, and Live Oak.
        const cluster = clusters.find((feature) => (feature.properties?.point_count ?? 0) >= 2);
        const clusterCenter = cluster?.geometry?.coordinates;
        if (!clusterCenter) return { error: "no cluster", counts };
        await settle(() => map.jumpTo({ center: clusterCenter as [number, number], zoom: 18.6 }));
        const read = () => {
          const center = map.getCenter();
          return { lng: center.lng, lat: center.lat, zoom: map.getZoom() };
        };
        const bodies = map.queryRenderedFeatures({ layers: ["pin-body"] });
        const pin = bodies.find((feature) => feature.properties?.id);
        const pinId = pin?.properties?.id || "";
        if (!pinId) return { error: "no pin-body at zoom 18.6", pre: read() };
        const pre = read();
        const openChrome = {
          titleTop: 12,
          toolsTop: 12,
          zoomTop: 12,
          zoomHeight: 96,
          rightInset: 8,
          sheetHeight: 386,
          fontScale: 1,
          controlsRight: 0,
          browseControls: 0,
        };
        const closeChrome = { ...openChrome, sheetHeight: 0, controlsRight: 227, browseControls: 1 };
        // React runs the chrome effect before the selection effect.
        await settle(() => {
          win.setChrome(openChrome);
          win.setSelected(pinId);
        });
        await settle(() => {
          win.setChrome(closeChrome);
          win.setSelected(null);
        });
        await new Promise((resolve) => setTimeout(resolve, 400));
        const post = read();
        const savedPoint = map.project([pre.lng, pre.lat]);
        const now = map.project([post.lng, post.lat]);
        return {
          pinId,
          pre,
          post,
          pixelShift: Math.hypot(savedPoint.x - now.x, savedPoint.y - now.y),
        };
      });
      console.log("R15-03", JSON.stringify(result));
      expect(result.error).toBeUndefined();
      const snap = result as { pre: CameraSnap; post: CameraSnap; pixelShift: number };
      expect(Math.abs(snap.post.zoom - snap.pre.zoom)).toBeLessThan(0.01);
      expect(snap.pixelShift).toBeLessThanOrEqual(1);
    } finally {
      await page.close();
    }
  }, 60000);

  it("R15-01 neighbour labels stay inside the screen and off other pins at 1.5x and 2x", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const failures: string[] = [];
    for (const scale of [1.5, 2]) {
      const page = await openMap({ width: 390, height: 844 });
      try {
        const report = await page.evaluate(async (fontScale) => {
          const win = window as unknown as {
            setChrome: (chrome: Record<string, number>) => void;
            setSelected: (id: string | null) => void;
            __qcMap: {
              once: (event: string, fn: () => void) => void;
              getCanvas: () => { clientWidth: number; clientHeight: number };
              project: (lngLat: [number, number]) => { x: number; y: number };
              queryRenderedFeatures: (
                geometry?: { layers: string[] } | [number, number],
                options?: { layers: string[] },
              ) => {
                properties?: { id?: string; name?: string };
                geometry?: { coordinates?: [number, number] };
              }[];
            };
          };
          const map = win.__qcMap;
          const settle = (move: () => void) =>
            new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, 2500);
              map.once("idle", () => {
                clearTimeout(timer);
                resolve();
              });
              move();
            });
          const sheetHeight = 386;
          await settle(() => {
            win.setChrome({
              titleTop: 12,
              toolsTop: 12,
              zoomTop: 12,
              zoomHeight: 96,
              rightInset: 8,
              sheetHeight,
              fontScale,
              controlsRight: 0,
              browseControls: 0,
            });
            win.setSelected("lantana");
          });
          const canvas = map.getCanvas();
          const width = canvas.clientWidth;
          const height = canvas.clientHeight;
          const layers = ["pin-label", "nearby-label"].filter((layer) =>
            (map as unknown as { getLayer: (id: string) => unknown }).getLayer(layer),
          );
          const seesJubilee = () => {
            for (let y = 2; y <= height - 2; y += 12) {
              for (let x = 2; x <= width - 2; x += 14) {
                const hit = map.queryRenderedFeatures([x, y], { layers }).some((feature) =>
                  (feature.properties?.name || "").indexOf("Orange Jubilee") === 0,
                );
                if (hit) return true;
              }
            }
            return false;
          };
          let shown = false;
          for (let attempt = 0; attempt < 16 && !shown; attempt += 1) {
            await new Promise((resolve) => setTimeout(resolve, 300));
            shown = seesJubilee();
          }
          const clipped = new Set<string>();
          for (let y = 0; y < height; y += 3) {
            for (const x of [1, width - 2]) {
              map.queryRenderedFeatures([x, y], { layers }).forEach((feature) => {
                if (feature.properties?.name) clipped.add(feature.properties.name);
              });
            }
          }
          for (let x = 0; x < width; x += 3) {
            map.queryRenderedFeatures([x, 1], { layers }).forEach((feature) => {
              if (feature.properties?.name) clipped.add(feature.properties.name);
            });
          }
          const rendered = map
            .queryRenderedFeatures({ layers })
            .map((feature) => feature.properties?.name || "")
            .filter(Boolean);
          let jubilee: { x: number; y: number } | null = null;
          map.queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] }).forEach((feature) => {
            if (jubilee || feature.properties?.id !== "tecoma-orange-jubilee") return;
            const coords = feature.geometry?.coordinates;
            if (!coords) return;
            jubilee = map.project(coords as [number, number]);
          });
          const covering: string[] = [];
          let jubileeLabel = false;
          if (jubilee) {
            const spot = jubilee as { x: number; y: number };
            const seen = new Set<string>();
            for (let dy = -36; dy <= 36; dy += 4) {
              for (let dx = -36; dx <= 36; dx += 4) {
                if (dx * dx + dy * dy > 36 * 36) continue;
                map.queryRenderedFeatures([spot.x + dx, spot.y + dy], { layers }).forEach((feature) => {
                  const name = feature.properties?.name || "";
                  if (!name || name.indexOf("Orange Jubilee") === 0 || seen.has(name)) return;
                  seen.add(name);
                  covering.push(name);
                });
              }
            }
            for (let y = 2; y <= height - 2 && !jubileeLabel; y += 8) {
              for (let x = 2; x <= width - 2; x += 10) {
                if (x < 2 || y < 2 || x > width - 2 || y > height - 2) continue;
                const hit = map.queryRenderedFeatures([x, y], { layers }).some((feature) =>
                  (feature.properties?.name || "").indexOf("Orange Jubilee") === 0,
                );
                if (hit) {
                  jubileeLabel = true;
                  break;
                }
              }
            }
          }
          return {
            clipped: [...clipped],
            rendered: [...new Set(rendered)],
            covering,
            jubileeOnScreen: Boolean(jubilee),
            jubileeLabel,
          };
        }, scale);
        console.log(`R15-01@${scale}`, JSON.stringify(report));
        if (!report.jubileeOnScreen) failures.push(`${scale}x Orange Jubilee pin is off screen`);
        if (report.clipped.length) failures.push(`${scale}x clipped: ${report.clipped.join(" / ")}`);
        if (report.covering.length) failures.push(`${scale}x a label covers a pin: ${report.covering.join(" / ")}`);
        if (report.rendered.length) failures.push(`${scale}x labels stay up while the card is open: ${report.rendered.join(" / ")}`);
      } finally {
        await page.close();
      }
    }
    expect(failures).toEqual([]);
  }, 90000);

  it("R15-02 neighbour labels stay above the card after a second pin tap", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const page = await openMap({ width: 390, height: 844 });
    try {
      const report = await page.evaluate(async () => {
        const win = window as unknown as {
          setChrome: (chrome: Record<string, number>) => void;
          setSelected: (id: string | null) => void;
          __qcMap: {
            once: (event: string, fn: () => void) => void;
            getCanvas: () => { clientWidth: number; clientHeight: number };
            queryRenderedFeatures: (
              geometry?: { layers: string[] } | [number, number],
              options?: { layers: string[] },
            ) => { properties?: { name?: string } }[];
          };
        };
        const map = win.__qcMap;
        const settle = (move: () => void) =>
          new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 2500);
            map.once("idle", () => {
              clearTimeout(timer);
              resolve();
            });
            move();
          });
        const sheetHeight = 386;
        const chrome = {
          titleTop: 12,
          toolsTop: 12,
          zoomTop: 12,
          zoomHeight: 96,
          rightInset: 8,
          sheetHeight,
          fontScale: 1,
          controlsRight: 0,
          browseControls: 0,
        };
        await settle(() => {
          win.setChrome(chrome);
          win.setSelected("lantana");
        });
        await settle(() => win.setSelected("ocotillo"));
        await new Promise((resolve) => setTimeout(resolve, 1800));
        const canvas = map.getCanvas();
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const cardTop = height - sheetHeight;
        const layers = ["pin-label", "nearby-label"].filter((layer) =>
          (map as unknown as { getLayer: (id: string) => unknown }).getLayer(layer),
        );
        const under = new Set<string>();
        for (let y = cardTop - 24; y < height; y += 4) {
          for (let x = 0; x < width; x += 6) {
            map.queryRenderedFeatures([x, y], { layers }).forEach((feature) => {
              if (feature.properties?.name) under.add(feature.properties.name);
            });
          }
        }
        return { under: [...under], cardTop, height };
      });
      console.log("R15-02", JSON.stringify(report));
      expect(report.under).toEqual([]);
    } finally {
      await page.close();
    }
  }, 60000);
});
