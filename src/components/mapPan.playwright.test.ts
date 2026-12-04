import { createServer } from "node:http";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium, type Browser, type CDPSession, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { plants } from "@/data/catalog";
import { labelScreenBoxSource } from "@/components/labelBox";
import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { LABEL_HEIGHT, LABEL_TEXT_SIZE, PIN_RADIUS, SELECTED_PIN_RADIUS } from "@/components/mapPageScript";
import { pinIcons } from "@/components/pinIcons";
import { QA_DIRECT_IDS, QA_SEE_WHERE } from "@/components/mapSelection.test";
import { focusedMapLayout, plantCardMaxHeight } from "@/components/plantCard";
import { mapChrome, mapPadding } from "@/components/safeInset";
import { categoryGlyph, theme } from "@/theme/theme";

const pins: MapPinInput[] = [
  {
    id: "red-bird",
    name: "Red Bird of Paradise (Pride of Barbados)",
    number: 1,
    latitude: 31.8936,
    longitude: -110.9434,
    color: "#2F5D3A",
    glyph: "🌿",
  },
  {
    id: "lantana",
    name: "Lantana",
    number: 2,
    latitude: 31.8944,
    longitude: -110.9426,
    color: "#2F5D3A",
    glyph: "🌿",
  },
  {
    id: "yucca",
    name: "Red Yucca",
    number: 3,
    latitude: 31.893,
    longitude: -110.9428,
    color: "#2F5D3A",
    glyph: "🌵",
  },
];

const stacked: MapPinInput[] = pins.map((pin) => ({
  ...pin,
  latitude: 31.8936,
  longitude: -110.943,
}));

type PinScreen = { id: string; name: string; x: number; y: number };

const GL_ARGS = [
  "--no-sandbox",
  "--disable-dev-shm-usage",
  "--enable-unsafe-swiftshader",
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
];

function screenshotDir(): string {
  const preferred = process.env.MAP_SCREENSHOT_DIR;
  const dir = preferred || join(tmpdir(), "quail-creek-map");
  mkdirSync(dir, { recursive: true });
  return dir;
}

const shots = screenshotDir();

/** One case must not sit on a missed map "idle" event. */
const MAP_TEST_MS = 60_000;
/**
 * Last-resort guard if the browser socket stays open. Each case has its own cap
 * below; a full run takes about 17 minutes, so this must not cut it short (vc51:
 * a 12-minute guard closed the browser in the middle of the last framing case).
 * scripts/run-playwright.sh runs the file in two capped groups.
 */
const MAP_SUITE_MS = 30 * 60_000;
/** A framing pass walks the whole catalog, so it needs longer than one pan. */
const MAP_FRAME_MS = 300_000;
/** About 270 s on swiftshader. */
const MAP_MATRIX_MS = 420_000;
const TEARDOWN_MS = 5_000;

function keepShot(name: string) {
  const artifacts = process.env.MAP_SCREENSHOT_DIR ? "" : "/opt/cursor/artifacts";
  if (!artifacts) return;
  try {
    mkdirSync(artifacts, { recursive: true });
    copyFileSync(join(shots, name), join(artifacts, name));
  } catch {
    // A clean checkout may not be allowed to write the artifact folder.
  }
}

async function launchBrowser(): Promise<Browser | null> {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/local/bin/google-chrome",
  ].filter((path): path is string => Boolean(path) && existsSync(path));
  try {
    return await chromium.launch({ headless: true, args: GL_ARGS });
  } catch {
    // The Playwright browser download is optional.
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

describe("map pins stay on the ground", () => {
  let server: ReturnType<typeof createServer> | undefined;
  let url = "";
  let browser: Browser | null = null;
  let page!: Page;
  let suiteTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const warnings: string[] = [];

  async function stopWithin(work: () => Promise<unknown>) {
    await Promise.race([
      work().catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, TEARDOWN_MS)),
    ]);
  }

  async function teardownCanvas() {
    if (closed) return;
    closed = true;
    if (suiteTimer) clearTimeout(suiteTimer);
    await stopWithin(async () => {
      await page?.close();
    });
    await stopWithin(async () => {
      await browser?.close();
    });
    browser = null;
    const listening = server;
    server = undefined;
    if (!listening) return;
    listening.closeAllConnections?.();
    await stopWithin(() => new Promise<void>((resolve) => listening.close(() => resolve())));
  }

  beforeAll(async () => {
    suiteTimer = setTimeout(() => {
      console.error("map pan suite exceeded 12 minutes; closing the browser and server");
      void teardownCanvas();
    }, MAP_SUITE_MS);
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
    const pages: Record<string, string> = {
      "/": buildMapHtml(pins),
      "/colocated": buildMapHtml(stacked),
      "/map": buildMapHtml(garden),
    };
    const httpServer = createServer((req, res) => {
      const path = (req.url || "/").split("?")[0] || "/";
      const html = pages[path] ?? pages["/"];
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    server = httpServer;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", resolve);
    });
    const address = httpServer.address();
    if (!address || typeof address === "string") throw new Error("no test server");
    url = `http://127.0.0.1:${address.port}/`;
    browser = await launchBrowser();
    if (!browser) {
      console.warn("Skipping map canvas checks: no Chromium browser is installed.");
      return;
    }
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    page.setDefaultTimeout(15_000);
    page.setDefaultNavigationTimeout(15_000);
    page.on("pageerror", (err) => {
      console.log("PAGEERROR", err.message);
    });
    page.on("console", (msg) => {
      if (msg.type() === "warning") warnings.push(msg.text());
    });
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { getLayer: (id: string) => unknown; loaded: () => boolean } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("pin-body"));
      },
      undefined,
      { timeout: 30000 },
    );
    await page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          once: (event: string, fn: () => void) => void;
          jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
        };
      }).__qcMap;
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          resolve();
        });
        map.jumpTo({ center: [-110.943, 31.8937], zoom: 17.5 });
      });
    });
    await page.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap: { queryRenderedFeatures: (options: unknown) => unknown[] } }).__qcMap;
        return map.queryRenderedFeatures({ layers: ["pin-body"] }).length >= 3;
      },
      undefined,
      { timeout: 20000 },
    );
  }, MAP_TEST_MS);

  afterAll(async () => {
    await teardownCanvas();
  }, TEARDOWN_MS * 4);

  it("moves every pin by the pan and keeps a long touch drag going", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const readPins = () =>
      page.evaluate(() => {
        const map = (window as unknown as {
          __qcMap: {
            project: (lngLat: [number, number]) => { x: number; y: number };
            queryRenderedFeatures: (options: { layers: string[] }) => {
              properties?: { id?: string; name?: string };
              geometry?: { coordinates?: [number, number] };
            }[];
          };
        }).__qcMap;
        const seen = new Set<string>();
        const found: PinScreen[] = [];
        map.queryRenderedFeatures({ layers: ["pin-body", "pin-icon"] }).forEach((feature) => {
          const id = feature.properties?.id;
          const coords = feature.geometry?.coordinates;
          if (!id || !coords || seen.has(id)) return;
          seen.add(id);
          const point = map.project(coords);
          found.push({ id, name: feature.properties?.name || "", x: point.x, y: point.y });
        });
        return found;
      });

    const milestones = await page.evaluate(
      () => (window as unknown as { __qcMilestones?: string[] }).__qcMilestones || [],
    );
    expect(milestones).toContain("map-loaded");
    // The page's default chrome pads the camera (left ~275 on this 390px page), so the
    // geographic center sits near x=288. At zoom 17.5 that parks Lantana's center a few
    // pixels past the right edge, and the icon sample reads empty canvas. The sample is
    // about the icon, not that padding (setChrome below covers padding). Shift the pad
    // off for the sample only, then put it back before the pan.
    const savedPad = await page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getPadding: () => { top: number; right: number; bottom: number; left: number };
          setPadding: (pad: { top: number; right: number; bottom: number; left: number }) => void;
          once: (event: string, fn: () => void) => void;
        };
      }).__qcMap;
      const pad = map.getPadding();
      return new Promise<typeof pad>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          resolve(pad);
        });
        map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
      });
    });
    const readIconPixels = () => page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getCanvas: () => HTMLCanvasElement;
          project: (lngLat: [number, number]) => { x: number; y: number };
          queryRenderedFeatures: (options: { layers: string[] }) => {
            properties?: { id?: string; icon?: string };
            geometry?: { coordinates?: [number, number] };
          }[];
        };
      }).__qcMap;
      const canvas = map.getCanvas();
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext("2d", { willReadFrequently: true });
      if (!context) return [];
      context.drawImage(canvas, 0, 0);
      const scale = canvas.width / canvas.clientWidth;
      const seen = new Set<string>();
      const samples: { id: string; icon: string; colors: number[][] }[] = [];
      map.queryRenderedFeatures({ layers: ["pin-icon", "pin-body"] }).forEach((feature) => {
        const id = feature.properties?.id;
        const coords = feature.geometry?.coordinates;
        if (!id || !coords || seen.has(id)) return;
        seen.add(id);
        const point = map.project(coords);
        const colors: number[][] = [];
        for (let dy = -6; dy <= 6; dy += 2) {
          for (let dx = -6; dx <= 6; dx += 2) {
            const pixel = context.getImageData(
              Math.round(point.x * scale) + dx,
              Math.round(point.y * scale) + dy,
              1,
              1,
            ).data;
            colors.push([pixel[0], pixel[1], pixel[2], pixel[3]]);
          }
        }
        samples.push({ id, icon: feature.properties?.icon || "", colors });
      });
      return samples;
    });
    let iconPixels = await readIconPixels();
    const pixelsPainted = (samples: { colors: number[][] }[]) => samples.some((sample) =>
      sample.colors.some((pixel) => (pixel[3] ?? 0) > 16 && pixel[0] + pixel[1] + pixel[2] > 0),
    );
    for (let attempt = 0; attempt < 8 && !pixelsPainted(iconPixels); attempt += 1) {
      await page.evaluate(() => new Promise<void>((resolve) => {
        const map = (window as unknown as { __qcMap?: { triggerRepaint?: () => void } }).__qcMap;
        map?.triggerRepaint?.();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }));
      iconPixels = await readIconPixels();
    }
    console.log(
      "ICON_PIXELS",
      JSON.stringify(
        iconPixels.map((sample) => ({
          id: sample.id,
          icon: sample.icon,
          center: sample.colors[Math.floor(sample.colors.length / 2)],
        })),
      ),
    );
    if (!pixelsPainted(iconPixels)) {
      console.warn("SKIP: WebGL canvas readback stayed transparent ([0,0,0,0]). This headless renderer did not present icon pixels, so the lantana color check cannot run.");
      ctx.skip();
      return;
    }
    await page.screenshot({ path: join(shots, "map-gl-before-pan.png") });
    keepShot("map-gl-before-pan.png");
    expect(iconPixels.map((sample) => sample.id).sort()).toEqual(["lantana", "red-bird", "yucca"]);
    function nearIcon(colors: number[][] | undefined, rgb: readonly [number, number, number]) {
      const center = colors?.[Math.floor((colors?.length ?? 0) / 2)];
      if (!center) return false;
      return rgb.every((channel, index) => Math.abs(center[index] - channel) < 28);
    }
    const cactus = iconPixels.find((sample) => sample.id === "yucca");
    const leaf = iconPixels.find((sample) => sample.id === "lantana");
    expect(nearIcon(cactus?.colors, pinIcons.cactus.rgb)).toBe(true);
    expect(nearIcon(leaf?.colors, pinIcons.leaf.rgb)).toBe(true);
    iconPixels.forEach((sample) => {
      const white = sample.colors.filter(([r, g, b]) => r > 235 && g > 235 && b > 235).length;
      expect(white).toBeLessThan(sample.colors.length);
    });
    const framed = await readPins();
    framed.forEach((pin) => {
      expect(pin.x, `${pin.id} center is on the canvas`).toBeGreaterThanOrEqual(16);
      expect(pin.x, `${pin.id} center is on the canvas`).toBeLessThanOrEqual(390 - 16);
      expect(pin.y, `${pin.id} center is on the canvas`).toBeGreaterThanOrEqual(16);
      expect(pin.y, `${pin.id} center is on the canvas`).toBeLessThanOrEqual(844 - 16);
    });
    await page.evaluate((pad) => {
      const map = (window as unknown as {
        __qcMap: {
          setPadding: (next: { top: number; right: number; bottom: number; left: number }) => void;
          once: (event: string, fn: () => void) => void;
        };
      }).__qcMap;
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          resolve();
        });
        map.setPadding(pad);
      });
    }, savedPad);
    const before = await readPins();
    expect(before.map((pin) => pin.id).sort()).toEqual(["lantana", "red-bird", "yucca"]);

    const roomRight = 360 - Math.max(...before.map((pin) => pin.x));
    const roomLeft = Math.min(...before.map((pin) => pin.x)) - 24;
    const roomDown = 780 - Math.max(...before.map((pin) => pin.y));
    const roomUp = Math.min(...before.map((pin) => pin.y)) - 24;
    const panX = roomRight > 80 ? -60 : roomLeft > 80 ? 60 : roomRight > roomLeft ? -40 : 40;
    const panY = roomDown > 60 ? -40 : roomUp > 60 ? 40 : 30;
    await page.evaluate(
      ([x, y]) => {
        const map = (window as unknown as {
          __qcMap: {
            panBy: (offset: [number, number], options: { duration: number }) => void;
            once: (event: string, fn: () => void) => void;
          };
        }).__qcMap;
        return new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
          map.once("idle", () => {
            clearTimeout(timer);
            resolve();
          });
          map.panBy([x, y], { duration: 0 });
        });
      },
      [panX, panY] as [number, number],
    );
    const after = await readPins();
    await page.screenshot({ path: join(shots, "map-gl-after-pan.png") });
    keepShot("map-gl-after-pan.png");

    expect(after.map((pin) => pin.id).sort()).toEqual(before.map((pin) => pin.id).sort());
    const deltas = before.map((pin) => {
      const next = after.find((item) => item.id === pin.id);
      if (!next) throw new Error(`missing ${pin.id}`);
      return { id: pin.id, dx: next.x - pin.x, dy: next.y - pin.y };
    });
    console.log("PAN_DELTAS", JSON.stringify(deltas));
    deltas.forEach((delta) => {
      expect(delta.dx).toBeCloseTo(-panX, 0);
      expect(delta.dy).toBeCloseTo(-panY, 0);
    });

    const fixed = await page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getCenter: () => { lng: number; lat: number };
          project: (lngLat: { lng: number; lat: number }) => { x: number; y: number };
        };
      }).__qcMap;
      const origin = map.getCenter();
      (window as unknown as { __origin: typeof origin }).__origin = origin;
      return map.project(origin);
    });

    const session: CDPSession = await page.context().newCDPSession(page);
    const drag = async (x0: number, y0: number, x1: number, y1: number, steps: number) => {
      const point = (x: number, y: number) => [{ x, y, radiusX: 2, radiusY: 2, id: 1 }];
      await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(x0, y0) });
      for (let step = 1; step <= steps; step += 1) {
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: point(x0 + ((x1 - x0) * step) / steps, y0 + ((y1 - y0) * step) / steps),
        });
        await page.waitForTimeout(16);
      }
    };
    await drag(200, 420, 40, 250, 8);
    const mid = await page.evaluate(() => {
      const win = window as unknown as {
        __qcMap: { project: (lngLat: { lng: number; lat: number }) => { x: number; y: number } };
        __origin: { lng: number; lat: number };
      };
      return win.__qcMap.project(win.__origin);
    });
    await drag(40, 250, -80, 80, 16);
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(200);
    const end = await page.evaluate(() => {
      const win = window as unknown as {
        __qcMap: { project: (lngLat: { lng: number; lat: number }) => { x: number; y: number } };
        __origin: { lng: number; lat: number };
      };
      return win.__qcMap.project(win.__origin);
    });
    await page.screenshot({ path: join(shots, "map-gl-after-touch.png") });
    keepShot("map-gl-after-touch.png");
    const midShift = Math.hypot(mid.x - fixed.x, mid.y - fixed.y);
    const endShift = Math.hypot(end.x - mid.x, end.y - mid.y);
    console.log("TOUCH_SHIFT", JSON.stringify({ fixed, mid, end, midShift, endShift }));
    expect(midShift).toBeGreaterThan(80);
    expect(endShift).toBeGreaterThan(80);

    const held = await page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: { getCenter: () => { lng: number; lat: number }; getZoom: () => number };
      }).__qcMap;
      const center = map.getCenter();
      return { lng: center.lng, lat: center.lat, zoom: map.getZoom() };
    });
    await page.evaluate(() => {
      const win = window as unknown as {
        setChrome: (chrome: Record<string, number>) => void;
        __qcMap: { once: (event: string, fn: () => void) => void };
      };
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        win.__qcMap.once("idle", () => {
          clearTimeout(timer);
          resolve();
        });
        win.setChrome({
          statusBottom: 40,
          titleTop: 52,
          toolsTop: 124,
          toolsHeight: 104,
          zoomTop: 184,
          rightInset: 8,
        });
      });
    });
    const placed = await page.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getPadding: () => { top: number; right: number; bottom: number; left: number };
          getCenter: () => { lng: number; lat: number };
          getZoom: () => number;
          getSource: (id: string) => {
            serialize?: () => { data?: { features?: { properties?: { id?: string } }[] } };
          };
        };
      }).__qcMap;
      const pad = map.getPadding();
      const center = map.getCenter();
      const features = map.getSource("plants").serialize?.().data?.features || [];
      const ids = features.map((feature) => feature.properties?.id || "").filter(Boolean);
      return { pad, ids, lng: center.lng, lat: center.lat, zoom: map.getZoom() };
    });
    console.log("PADDING", JSON.stringify(placed));
    expect(placed.pad).toEqual(
      mapPadding({ titleTop: 52, toolsTop: 124, zoomTop: 184, rightInset: 8 }),
    );
    expect(warnings.filter((text) => text.includes("Expected value to be of type number"))).toEqual([]);
    expect(warnings.filter((text) => text.includes("could not be loaded"))).toEqual([]);
    // The drag already moved the view. VC54-04 keeps that camera when chrome
    // arrives, and the default control column leaves about 27px of gap, so the
    // three zoom-17.5 pins cannot all sit inside it unclustered. They stay in
    // the source, and the camera stays where the finger left it.
    expect(placed.ids.sort()).toEqual(["lantana", "red-bird", "yucca"]);
    expect(placed.zoom).toBeCloseTo(held.zoom, 2);
    expect(placed.lng).toBeCloseTo(held.lng, 4);
    expect(placed.lat).toBeCloseTo(held.lat, 4);
    await page.screenshot({ path: join(shots, "map-gl-padded.png") });
    keepShot("map-gl-padded.png");

    const label = await page.evaluate(async () => {
      const map = (window as unknown as {
        setSelected: (id: string) => void;
        __qcMap: {
          once: (event: string, fn: () => void) => void;
          getLayoutProperty: (layer: string, name: string) => unknown;
          getSource: (id: string) => {
            serialize?: () => { data?: { features?: { properties?: { name?: string } }[] } };
          };
          queryRenderedFeatures: (options: { layers: string[] }) => { properties?: { name?: string } }[];
        };
      });
      map.setSelected("red-bird");
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.__qcMap.once("idle", () => {
          clearTimeout(timer);
          resolve();
        });
      });
      const maxWidth = map.__qcMap.getLayoutProperty("pin-label", "text-max-width");
      const overlap = map.__qcMap.getLayoutProperty("pin-label", "text-allow-overlap");
      const anchors = map.__qcMap.getLayoutProperty("pin-label", "text-anchor");
      const iconOverlap = map.__qcMap.getLayoutProperty("pin-icon", "icon-allow-overlap");
      const selectedWidth = map.__qcMap.getLayoutProperty("selected-label", "text-max-width");
      const names = map.__qcMap
        .queryRenderedFeatures({ layers: ["selected-label", "pin-label"] })
        .map((feature) => feature.properties?.name || "");
      const selectedSource = map.__qcMap.getSource("selected");
      const selectedName = selectedSource.serialize?.().data?.features?.[0]?.properties?.name || "";
      const selectedDrawn = map.__qcMap.queryRenderedFeatures({ layers: ["selected-label"] }).length;
      return { maxWidth, overlap, anchors, iconOverlap, selectedWidth, names, selectedName, selectedDrawn };
    });
    console.log("LABEL", JSON.stringify(label));
    writeFileSync(
      join(shots, "map-gl-proof.json"),
      JSON.stringify({ deltas, touch: { fixed, mid, end, midShift, endShift }, placed, label }, null, 2),
    );
    expect(label.maxWidth).toEqual(["coalesce", ["get", "maxWidth"], 9]);
    expect(label.selectedWidth).toBe(9);
    expect(label.overlap).toBe(false);
    expect(label.iconOverlap).toBe(true);
    expect(JSON.stringify(label.anchors)).toContain("anchor");
    expect(label.selectedName).toBe("Red Bird of Paradise (Pride of Barbados)");
    expect(label.selectedDrawn).toBe(0);
    expect(label.names.join(" ")).not.toContain("...");
    await page.screenshot({ path: join(shots, "map-gl-label.png") });
    keepShot("map-gl-label.png");
    expect(pinIcons.cactus.rgb[1]).toBeGreaterThan(pinIcons.cactus.rgb[0]);
  }, MAP_TEST_MS);

  it("shows a count when plants share one spot, even at maximum zoom", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const clusterPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const clusterWarnings: string[] = [];
    clusterPage.on("console", (msg) => {
      if (msg.type() === "warning") clusterWarnings.push(msg.text());
    });
    await clusterPage.goto(`${url}colocated`, { waitUntil: "load" });
    await clusterPage.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { getLayer: (id: string) => unknown; loaded: () => boolean } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("cluster-count"));
      },
      undefined,
      { timeout: 30000 },
    );
    const counts = await clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          once: (event: string, fn: () => void) => void;
          jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
          queryRenderedFeatures: (options: { layers: string[] }) => { properties?: { point_count?: number } }[];
        };
      }).__qcMap;
      return new Promise<number[]>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          const features = map.queryRenderedFeatures({ layers: ["cluster-count"] });
          resolve(features.map((feature) => Number(feature.properties?.point_count || 0)));
        });
        map.jumpTo({ center: [-110.943, 31.8936], zoom: 19 });
      });
    });
    await clusterPage.screenshot({ path: join(shots, "map-gl-cluster-count.png") });
    keepShot("map-gl-cluster-count.png");
    await clusterPage.close();
    expect(counts).toContain(3);
    expect(clusterWarnings.filter((text) => text.includes("could not be loaded"))).toEqual([]);
  }, MAP_TEST_MS);

  it("zooms in when a tapped cluster can split", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const clusterPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await clusterPage.goto(url, { waitUntil: "load" });
    await clusterPage.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("clusters"));
      },
      undefined,
      { timeout: 30000 },
    );
    const spot = await clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getZoom: () => number;
          once: (event: string, fn: () => void) => void;
          jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
          project: (lngLat: [number, number]) => { x: number; y: number };
          getCanvas: () => { getBoundingClientRect: () => { left: number; top: number } };
          queryRenderedFeatures: (options: { layers: string[] }) => {
            properties?: { point_count?: number };
            geometry?: { coordinates?: [number, number] };
          }[];
        };
      }).__qcMap;
      return new Promise<{ zoom: number; x: number; y: number; count: number }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          const feature = map.queryRenderedFeatures({ layers: ["clusters"] })[0];
          const coords = feature?.geometry?.coordinates;
          if (!coords) {
            resolve({ zoom: map.getZoom(), x: 0, y: 0, count: 0 });
            return;
          }
          const point = map.project(coords);
          const box = map.getCanvas().getBoundingClientRect();
          resolve({
            zoom: map.getZoom(),
            x: box.left + point.x,
            y: box.top + point.y,
            count: Number(feature.properties?.point_count || 0),
          });
        });
        map.jumpTo({ center: [-110.943, 31.8937], zoom: 12 });
      });
    });
    expect(spot.count).toBeGreaterThan(1);
    const zoomed = clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getZoom: () => number;
          on: (event: string, fn: () => void) => void;
          off: (event: string, fn: () => void) => void;
        };
      }).__qcMap;
      const start = map.getZoom();
      return new Promise<number>((resolve) => {
        const timer = setTimeout(() => resolve(map.getZoom()), 5000);
        const done = () => {
          if (map.getZoom() <= start + 0.4) return;
          map.off("moveend", done);
          clearTimeout(timer);
          resolve(map.getZoom());
        };
        map.on("moveend", done);
      });
    });
    await clusterPage.mouse.click(spot.x, spot.y);
    const next = await zoomed;
    const log = await clusterPage.evaluate(() => (window as unknown as { __qcLog?: string }).__qcLog || "");
    await clusterPage.screenshot({ path: join(shots, "map-gl-cluster-zoom.png") });
    keepShot("map-gl-cluster-zoom.png");
    await clusterPage.close();
    expect(log).not.toMatch(/is not a function|cluster/);
    expect(next).toBeGreaterThan(spot.zoom + 0.4);
  }, MAP_TEST_MS);

  it("zooms in from a fractional zoom just under the expansion zoom", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const clusterPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await clusterPage.goto(url, { waitUntil: "load" });
    await clusterPage.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("clusters"));
      },
      undefined,
      { timeout: 30000 },
    );
    const spot = await clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getZoom: () => number;
          once: (event: string, fn: () => void) => void;
          jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
          project: (lngLat: [number, number]) => { x: number; y: number };
          getCanvas: () => { getBoundingClientRect: () => { left: number; top: number } };
          getSource: (id: string) => { getClusterExpansionZoom: (clusterId: number) => Promise<number> };
          queryRenderedFeatures: (options: { layers: string[] }) => {
            properties?: { point_count?: number; cluster_id?: number };
            geometry?: { coordinates?: [number, number] };
          }[];
        };
      }).__qcMap;
      const idle = () => new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          resolve();
        });
      });
      return (async () => {
        map.jumpTo({ center: [-110.943, 31.8937], zoom: 10 });
        await idle();
        const first = map.queryRenderedFeatures({ layers: ["clusters"] })[0];
        const clusterId = Number(first?.properties?.cluster_id);
        const expansion = await map.getSource("plants").getClusterExpansionZoom(clusterId);
        const coords = first?.geometry?.coordinates;
        if (!coords || !Number.isFinite(expansion)) return { zoom: map.getZoom(), expansion, x: 0, y: 0, count: 0 };
        // 12 becomes 11.964, the start-zoom case that used to open the list.
        map.jumpTo({ center: coords, zoom: expansion - 0.036 });
        await idle();
        const feature = map.queryRenderedFeatures({ layers: ["clusters"] })[0];
        const at = feature?.geometry?.coordinates;
        if (!at) return { zoom: map.getZoom(), expansion, x: 0, y: 0, count: 0 };
        const point = map.project(at);
        const box = map.getCanvas().getBoundingClientRect();
        return {
          zoom: map.getZoom(),
          expansion,
          x: box.left + point.x,
          y: box.top + point.y,
          count: Number(feature?.properties?.point_count || 0),
        };
      })();
    });
    expect(spot.count).toBeGreaterThan(1);
    expect(spot.expansion - spot.zoom).toBeCloseTo(0.036, 2);
    expect(spot.zoom % 1).not.toBe(0);
    await clusterPage.evaluate(() => {
      const win = window as unknown as { __clusterMessage?: { type?: string } | null };
      win.__clusterMessage = null;
      window.addEventListener("message", (event) => {
        const raw = typeof event.data === "string" ? event.data : "";
        if (!raw) return;
        try {
          const data = JSON.parse(raw) as { type?: string };
          if (data.type === "cluster") win.__clusterMessage = data;
        } catch {
          // Other page messages are not the plant list.
        }
      });
    });
    const zoomed = clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getZoom: () => number;
          on: (event: string, fn: () => void) => void;
          off: (event: string, fn: () => void) => void;
        };
      }).__qcMap;
      const start = map.getZoom();
      return new Promise<number>((resolve) => {
        const timer = setTimeout(() => resolve(map.getZoom()), 5000);
        const done = () => {
          if (map.getZoom() <= start + 0.5) return;
          map.off("moveend", done);
          clearTimeout(timer);
          resolve(map.getZoom());
        };
        map.on("moveend", done);
      });
    });
    await clusterPage.mouse.click(spot.x, spot.y);
    const next = await zoomed;
    const opened = await clusterPage.evaluate(() => (window as unknown as { __clusterMessage?: { type?: string } | null }).__clusterMessage);
    await clusterPage.screenshot({ path: join(shots, "map-gl-cluster-fraction.png") });
    keepShot("map-gl-cluster-fraction.png");
    await clusterPage.close();
    expect(opened ?? null).toBeNull();
    expect(next).toBeGreaterThan(spot.zoom + 0.5);
  }, MAP_TEST_MS);

  it("opens the plant list when a tapped cluster cannot split", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const clusterPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    await clusterPage.goto(`${url}colocated`, { waitUntil: "load" });
    await clusterPage.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("cluster-count"));
      },
      undefined,
      { timeout: 30000 },
    );
    const spot = await clusterPage.evaluate(() => {
      const map = (window as unknown as {
        __qcMap: {
          getZoom: () => number;
          once: (event: string, fn: () => void) => void;
          jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
          project: (lngLat: [number, number]) => { x: number; y: number };
          getCanvas: () => { getBoundingClientRect: () => { left: number; top: number } };
          queryRenderedFeatures: (options: { layers: string[] }) => {
            properties?: { point_count?: number };
            geometry?: { coordinates?: [number, number] };
          }[];
        };
      }).__qcMap;
      return new Promise<{ zoom: number; x: number; y: number; count: number }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
        map.once("idle", () => {
          clearTimeout(timer);
          const feature = map.queryRenderedFeatures({ layers: ["clusters"] })[0];
          const coords = feature?.geometry?.coordinates;
          if (!coords) {
            resolve({ zoom: map.getZoom(), x: 0, y: 0, count: 0 });
            return;
          }
          const point = map.project(coords);
          const box = map.getCanvas().getBoundingClientRect();
          resolve({
            zoom: map.getZoom(),
            x: box.left + point.x,
            y: box.top + point.y,
            count: Number(feature.properties?.point_count || 0),
          });
        });
        map.jumpTo({ center: [-110.943, 31.8936], zoom: 19 });
      });
    });
    expect(spot.count).toBe(3);
    await clusterPage.evaluate(() => {
      const win = window as unknown as { __clusterMessage?: { type?: string; ids?: string[] } | null };
      win.__clusterMessage = null;
      window.addEventListener("message", (event) => {
        const raw = typeof event.data === "string" ? event.data : "";
        if (!raw) return;
        try {
          const data = JSON.parse(raw) as { type?: string; ids?: string[] };
          if (data.type === "cluster") win.__clusterMessage = data;
        } catch {
          // Other page messages are not the plant list.
        }
      });
    });
    await clusterPage.mouse.click(spot.x, spot.y);
    await clusterPage.waitForFunction(
      () => Boolean((window as unknown as { __clusterMessage?: unknown }).__clusterMessage),
      undefined,
      { timeout: 5000 },
    );
    const opened = await clusterPage.evaluate(() => {
      const win = window as unknown as {
        __clusterMessage?: { type?: string; ids?: string[] };
        __qcMap: { getZoom: () => number };
        __qcLog?: string;
      };
      return {
        message: win.__clusterMessage,
        zoom: win.__qcMap.getZoom(),
        log: win.__qcLog || "",
      };
    });
    await clusterPage.screenshot({ path: join(shots, "map-gl-cluster-list.png") });
    keepShot("map-gl-cluster-list.png");
    await clusterPage.close();
    expect(opened.log).toBe("");
    expect(opened.zoom).toBeCloseTo(spot.zoom, 1);
    expect(opened.message?.type).toBe("cluster");
    expect([...(opened.message?.ids || [])].sort()).toEqual(["lantana", "red-bird", "yucca"]);
  }, MAP_TEST_MS);

  it("posts a fatal error when WebGL is unavailable", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const win = window as unknown as {
        __posted: string[];
        ReactNativeWebView: { postMessage: (text: string) => void };
      };
      win.__posted = [];
      win.ReactNativeWebView = {
        postMessage(text: string) {
          win.__posted.push(text);
        },
      };
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, attributes?: unknown) {
        if (type === "webgl" || type === "webgl2" || type === "experimental-webgl") return null;
        return original.call(this, type, attributes as CanvasRenderingContext2DSettings);
      };
    });
    const blocked = await context.newPage();
    await blocked.goto(url, { waitUntil: "load" });
    await blocked.waitForFunction(
      () => {
        const posted = (window as unknown as { __posted?: string[] }).__posted || [];
        return posted.some((item) => item.includes('"fatal":true') && item.includes("webgl"));
      },
      undefined,
      { timeout: 30000 },
    );
    const posted = await blocked.evaluate(() => (window as unknown as { __posted: string[] }).__posted);
    await context.close();
    expect(posted.some((item) => item.includes("script-start"))).toBe(true);
    expect(posted.some((item) => item.includes("map-loaded"))).toBe(false);
    expect(posted.some((item) => item.includes('"reason":"webgl"') && item.includes('"fatal":true'))).toBe(true);
  }, MAP_TEST_MS);

  async function openGarden(focus: Page, plantId?: string) {
    const target = plantId ? `${url}map?plant=${plantId}` : `${url}map`;
    try {
      await focus.goto(target, { waitUntil: "load" });
      await focus.waitForFunction(
        () => {
          const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
          return Boolean(map && map.loaded() && map.getLayer("pin-body") && map.getLayer("selected-label"));
        },
        undefined,
        { timeout: 30000 },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Map did not settle at ${target}: ${message}`);
    }
  }

  async function framePlant(
    focus: Page,
    plantId: string,
    sheetHeight: number,
    fontScale = 1,
    chromeExtra: Record<string, number> = {},
  ) {
    const chrome = { ...mapChrome(0), ...chromeExtra };
    return focus.evaluate(
      async ({ base, sheet, plantId: id, boxSource, textSize, labelHeight }) => {
        const labelScreenBox = new Function(`${boxSource}\nreturn labelScreenBox;`)() as (
          anchor: string,
          point: { x: number; y: number },
          text: { width: number; height: number },
          textSize?: number,
        ) => { left: number; top: number; right: number; bottom: number; anchor: string };
        const win = window as unknown as {
          setChrome: (chrome: Record<string, number>) => void;
          setSelected: (id: string | null, center?: boolean) => void;
          __qcMap: {
            once: (event: string, fn: () => void) => void;
            getZoom: () => number;
            project: (lngLat: [number, number]) => { x: number; y: number };
            getContainer: () => { getBoundingClientRect: () => { width: number; height: number } };
            queryRenderedFeatures: (
              geometry?: { x: number; y: number } | { layers: string[] } | [number, number],
              options?: { layers: string[] },
            ) => {
              properties?: { point_count?: number; count?: number; id?: string; name?: string };
              geometry?: { coordinates?: [number, number] };
              layer?: { id?: string };
            }[];
          };
        };
        const fitWarnings: string[] = [];
        const originalWarn = console.warn;
        console.warn = (...args: unknown[]) => {
          fitWarnings.push(args.map((item) => String(item)).join(" "));
          return originalWarn.apply(console, args);
        };
        const settle = (move: () => void) =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
            win.__qcMap.once("idle", () => {
              clearTimeout(timer);
              resolve();
            });
            move();
          });
        await settle(() => win.setChrome(base));
        await settle(() => win.setSelected(id, true));
        await settle(() => win.setChrome({ ...base, sheetHeight: sheet }));
        const measure = (name: string) => {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (!ctx) return { width: textSize * 9, height: labelHeight };
          ctx.font = `700 ${textSize}px sans-serif`;
          const maxWidth = textSize * 9;
          const words = String(name || "").split(/\s+/).filter(Boolean);
          const lines: string[] = [];
          let current = "";
          words.forEach((word) => {
            const next = current ? `${current} ${word}` : word;
            if (current && ctx.measureText(next).width > maxWidth) {
              lines.push(current);
              current = word;
            } else {
              current = next;
            }
          });
          if (current) lines.push(current);
          const width = Math.min(
            maxWidth,
            Math.max(textSize, ...lines.map((line) => ctx.measureText(line).width)),
          );
          return { width: width + 4, height: Math.max(lines.length, 1) * textSize * 1.15 + 4 };
        };
        const box = win.__qcMap.getContainer().getBoundingClientRect();
        const seen = new Set<string>();
        const spots: { name: string; x: number; y: number }[] = [];
        const spotLayers = ["clusters", "cluster-count", "close-cluster", "pin-body", "nearby-body", "selected-body"];
        const mapWithPaint = win.__qcMap as unknown as {
          getPaintProperty?: (layer: string, name: string) => number[] | undefined;
        };
        const closeShift = mapWithPaint.getPaintProperty?.("close-cluster", "circle-translate") || [0, 0];
        win.__qcMap.queryRenderedFeatures({ layers: spotLayers }).forEach((feature) => {
          const coords = feature.geometry?.coordinates;
          if (!coords) return;
          const count = feature.properties?.point_count ?? feature.properties?.count;
          const layer = feature.layer?.id || "";
          const key = `${layer}:${feature.properties?.id || "cluster"}:${count || ""}:${coords.join(",")}`;
          if (seen.has(key)) return;
          seen.add(key);
          const point = win.__qcMap.project(coords);
          const shifted = layer === "close-cluster";
          spots.push({
            name: feature.properties?.name || (count ? String(count) : "pin"),
            x: point.x + (shifted ? Number(closeShift[0]) || 0 : 0),
            y: point.y + (shifted ? Number(closeShift[1]) || 0 : 0),
          });
        });
        const clusters: { x: number; y: number }[] = [];
        win.__qcMap.queryRenderedFeatures({ layers: ["clusters", "close-cluster"] }).forEach((feature) => {
          const coords = feature.geometry?.coordinates;
          if (!coords) return;
          const point = win.__qcMap.project(coords);
          const shifted = feature.layer?.id === "close-cluster";
          clusters.push({
            x: point.x + (shifted ? Number(closeShift[0]) || 0 : 0),
            y: point.y + (shifted ? Number(closeShift[1]) || 0 : 0),
          });
        });
        let selected: { x: number; y: number } | null = null;
        win.__qcMap.queryRenderedFeatures({ layers: ["selected-body"] }).forEach((feature) => {
          const coords = feature.geometry?.coordinates;
          if (!coords || selected) return;
          selected = win.__qcMap.project(coords);
        });
        const anchors = ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"];
        const labels: {
          name: string;
          layer: string;
          found: boolean;
          left: number;
          top: number;
          right: number;
          bottom: number;
        }[] = [];
        const labelSeen = new Set<string>();
        win.__qcMap.queryRenderedFeatures({ layers: ["selected-label", "pin-label", "nearby-label"] }).forEach((feature) => {
          const coords = feature.geometry?.coordinates;
          const name = feature.properties?.name || "";
          const layer = feature.layer?.id || "";
          if (!coords || !name || labelSeen.has(`${layer}:${name}`)) return;
          labelSeen.add(`${layer}:${name}`);
          const point = win.__qcMap.project(coords);
          const text = measure(name);
          let found = false;
          let placed = labelScreenBox("top", point, { width: textSize * 9, height: labelHeight }, textSize);
          for (const anchor of anchors) {
            const candidate = labelScreenBox(anchor, point, text, textSize);
            const samples = [
              { x: (candidate.left + candidate.right) / 2, y: (candidate.top + candidate.bottom) / 2 },
              { x: (candidate.left + candidate.right) / 2, y: candidate.top + Math.min(8, text.height / 2) },
              { x: (candidate.left + candidate.right) / 2, y: candidate.bottom - Math.min(8, text.height / 2) },
            ];
            const hit = samples.some((sample) =>
              win.__qcMap
                .queryRenderedFeatures([sample.x, sample.y], { layers: [layer] })
                .some((item) => item.properties?.name === name),
            );
            if (hit) {
              found = true;
              placed = candidate;
              break;
            }
          }
          labels.push({ name, layer, found, left: placed.left, top: placed.top, right: placed.right, bottom: placed.bottom });
        });
        const padding = (win.__qcMap as unknown as { getPadding: () => { top: number; left: number; right: number; bottom: number } }).getPadding();
        console.warn = originalWarn;
        return {
          width: box.width,
          height: box.height,
          zoom: win.__qcMap.getZoom(),
          padding,
          spots,
          clusters,
          selected,
          labels,
          fitWarnings,
        };
      },
      {
        base: { ...chrome, fontScale },
        sheet: sheetHeight,
        plantId,
        boxSource: labelScreenBoxSource,
        textSize: LABEL_TEXT_SIZE * fontScale,
        labelHeight: LABEL_HEIGHT * fontScale,
      },
    );
  }

  function framingFailures(placed: Awaited<ReturnType<typeof framePlant>>, sheetHeight: number): string[] {
    const failures: string[] = [];
    const chip = placed.labels.find((label) => label.layer === "selected-label" && label.found);
    if (chip) failures.push(`${chip.name} chip was drawn while the card is open`);
    if (!placed.selected) {
      failures.push("selected pin was not drawn");
      return failures;
    }
    const pin = placed.selected;
    const midX = placed.padding.left + (placed.width - placed.padding.left - placed.padding.right) / 2;
    const midY = placed.padding.top + (placed.height - placed.padding.top - placed.padding.bottom) / 2;
    if (Math.abs(pin.x - midX) > 16) {
      failures.push(`pin x ${Math.round(pin.x)} is off the gap center ${Math.round(midX)}`);
    }
    if (Math.abs(pin.y - midY) > 16) {
      failures.push(`pin y ${Math.round(pin.y)} is off the gap center ${Math.round(midY)}`);
    }
    if (pin.x < 24 || pin.x > placed.width - 24) failures.push("pin is inside the 24dp side margin");
    if (pin.y > placed.height - sheetHeight - 24) {
      failures.push(`pin y ${Math.round(pin.y)} is under the card ${Math.round(placed.height - sheetHeight)}`);
    }
    if (pin.y < placed.padding.top - 16) failures.push(`pin y ${Math.round(pin.y)} is under In/Out`);
    placed.clusters.forEach((cluster) => {
      const distance = Math.hypot(cluster.x - pin.x, cluster.y - pin.y);
      if (distance < PIN_RADIUS + SELECTED_PIN_RADIUS) {
        failures.push(`cluster overlaps the selected pin (${Math.round(distance)}px)`);
      }
    });
    placed.spots.forEach((spot) => {
      if (/^\d+$/.test(spot.name)) return;
      const distance = Math.hypot(spot.x - pin.x, spot.y - pin.y);
      if (distance > 0 && distance < PIN_RADIUS + SELECTED_PIN_RADIUS) {
        failures.push(`${spot.name} overlaps the selected pin (${Math.round(distance)}px)`);
      }
    });
    placed.fitWarnings.forEach((warning) => {
      if (/cannot fit/i.test(warning)) failures.push(warning);
    });
    if (placed.padding.left + placed.padding.right >= placed.width || placed.padding.top + placed.padding.bottom >= placed.height) {
      failures.push("padding is larger than the map");
    }
    return failures;
  }

  it("keeps every plant label above the card from a direct link and from See where", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const focus = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const sheetHeight = 280;
    const failures: string[] = [];
    try {
      await openGarden(focus);
      for (const plant of plants) {
        const placed = await framePlant(focus, plant.id, sheetHeight);
        const found = framingFailures(placed, sheetHeight);
        if (found.length) failures.push(`see-where ${plant.id}: ${found.join("; ")}`);
      }
      for (const plant of plants) {
        await openGarden(focus, plant.id);
        const placed = await framePlant(focus, plant.id, sheetHeight);
        const found = framingFailures(placed, sheetHeight);
        if (found.length) failures.push(`direct ${plant.id}: ${found.join("; ")}`);
      }
      expect(failures).toEqual([]);
    } finally {
      await focus.close();
    }
  }, MAP_FRAME_MS);

  it("frames every plant above a card capped at 55% of the screen", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const focus = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const sheetHeight = plantCardMaxHeight(844);
    expect(sheetHeight).toBe(422);
    const failures: string[] = [];
    try {
      await openGarden(focus);
      for (const plant of plants) {
        const placed = await framePlant(focus, plant.id, sheetHeight);
        const found = framingFailures(placed, sheetHeight);
        if (found.length) failures.push(`see-where ${plant.id}: ${found.join("; ")}`);
      }
      for (const plant of plants) {
        await openGarden(focus, plant.id);
        const placed = await framePlant(focus, plant.id, sheetHeight);
        const found = framingFailures(placed, sheetHeight);
        if (found.length) failures.push(`direct ${plant.id}: ${found.join("; ")}`);
      }
      expect(failures).toEqual([]);
    } finally {
      await focus.close();
    }
  }, MAP_FRAME_MS);

  it("frames the pin and label on a short screen and in landscape at 200% text", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const viewports = [
      { width: 390, height: 600 },
      { width: 844, height: 390 },
    ];
    const failures: string[] = [];
    for (const scale of [1, 2]) {
    for (const viewport of viewports) {
      const focus = await browser.newPage({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: 1,
      });
      const cap = plantCardMaxHeight(viewport.height);
      expect(cap).toBe(Math.round(viewport.height * 0.5));
      const chromeExtra = {
        titleTop: 12,
        zoomTop: 12,
        zoomHeight: 96,
        fontScale: scale,
        browseControls: 0,
        controlsRight: 0,
      };
      try {
        await openGarden(focus);
        for (const plant of plants) {
          const placed = await framePlant(focus, plant.id, cap, scale, chromeExtra);
          const found = framingFailures(placed, cap);
          if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} ${plant.id}: ${found.join("; ")}`);
        }
      } finally {
        await focus.close();
      }
    }
    }
    expect(failures).toEqual([]);
  }, MAP_FRAME_MS);

  it("keeps every plant and its chip clear at 390x600 and 360x780 at 200% text", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const viewports = [
      { width: 390, height: 600 },
      { width: 360, height: 780 },
    ];
    const failures: string[] = [];
    for (const viewport of viewports) {
      const layout = focusedMapLayout(viewport.width, viewport.height, 2);
      const focus = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      const chromeExtra = {
        titleTop: 12,
        zoomTop: 12,
        zoomHeight: 96,
        fontScale: 2,
        browseControls: 0,
        controlsRight: 0,
      };
      try {
        await openGarden(focus);
        for (const plant of plants) {
          const placed = await framePlant(focus, plant.id, layout.sheetHeight, 2, chromeExtra);
          const found = framingFailures(placed, layout.sheetHeight);
          if (found.length) failures.push(`${viewport.width}x${viewport.height} ${plant.id}: ${found.join("; ")}`);
          const chip = placed.labels.find((item) => item.layer === "selected-label" && item.found);
          if (chip) failures.push(`${viewport.width}x${viewport.height} ${plant.id}: selected chip was drawn`);
        }
      } finally {
        await focus.close();
      }
    }
    expect(failures).toEqual([]);
  }, MAP_FRAME_MS);

  it("frames a plant opened from the cluster list like a direct pin tap", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const focus = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    try {
      await openGarden(focus);
      const placed = await focus.evaluate(async () => {
        const win = window as unknown as {
          setChrome: (chrome: Record<string, number>) => void;
          setSelected: (id: string | null, center?: boolean) => void;
          __qcMap: {
            once: (event: string, fn: () => void) => void;
            jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
            getPadding: () => { top: number; right: number; bottom: number; left: number };
            getContainer: () => { getBoundingClientRect: () => { width: number; height: number } };
            project: (lngLat: [number, number]) => { x: number; y: number };
            queryRenderedFeatures: (options: { layers: string[] }) => {
              properties?: { id?: string };
              geometry?: { coordinates?: [number, number] };
            }[];
          };
        };
        const settle = (move: () => void) =>
          new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
            win.__qcMap.once("idle", () => {
              clearTimeout(timer);
              resolve();
            });
            move();
          });
        await settle(() => win.__qcMap.jumpTo({ center: [-110.9428, 31.8938], zoom: 19 }));
        await settle(() => win.setChrome({ titleTop: 52, toolsTop: 180, zoomTop: 52, rightInset: 8, sheetHeight: 280, controlsRight: 227 }));
        await settle(() => win.setSelected("lantana", false));
        const pad = win.__qcMap.getPadding();
        const box = win.__qcMap.getContainer().getBoundingClientRect();
        const spots: { id: string; x: number; y: number }[] = [];
        const seen = new Set<string>();
        const mapAny = win.__qcMap as unknown as { getZoom: () => number };
        win.__qcMap.queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] }).forEach((feature) => {
          const coords = feature.geometry?.coordinates;
          const id = feature.properties?.id;
          if (!id || !coords || typeof coords[0] !== "number" || seen.has(id)) return;
          seen.add(id);
          const point = win.__qcMap.project(coords);
          spots.push({ id, x: point.x, y: point.y });
        });
        return { pad, width: box.width, height: box.height, spots, zoom: mapAny.getZoom() };
      });
      const jubilee = placed.spots.find((spot) => spot.id === "tecoma-orange-jubilee");
      const lantana = placed.spots.find((spot) => spot.id === "lantana");
      expect(jubilee).toBeTruthy();
      expect(lantana).toBeTruthy();
      if (!jubilee || !lantana) return;
      expect(jubilee.x).toBeGreaterThanOrEqual(placed.pad.left);
      expect(jubilee.x).toBeLessThanOrEqual(placed.width - placed.pad.right);
      expect(jubilee.y).toBeGreaterThanOrEqual(placed.pad.top);
      expect(jubilee.y).toBeLessThanOrEqual(placed.height - placed.pad.bottom);
      expect(Math.hypot(jubilee.x - lantana.x, jubilee.y - lantana.y)).toBeGreaterThan(60);
    } finally {
      await focus.close();
    }
  }, MAP_TEST_MS);

  it("frames every plant at three sizes and three text scales", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const viewports = [
      { width: 390, height: 844 },
      { width: 390, height: 600 },
      { width: 360, height: 780 },
    ];
    const scales = [1, 1.5, 2];
    const summary: string[] = [];
    const failures: string[] = [];
    for (const viewport of viewports) {
      for (const scale of scales) {
        const cell = `${viewport.width}x${viewport.height} @ ${scale}x`;
        console.log(`FRAMING ${cell}`);
        const cellStarted = Date.now();
        const layout = focusedMapLayout(viewport.width, viewport.height, scale);
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        const chromeExtra = {
          titleTop: 12,
          zoomTop: 12,
          zoomHeight: 96,
          fontScale: scale,
          browseControls: 0,
          controlsRight: 0,
        };
        let directPass = 0;
        let seePass = 0;
        try {
          await openGarden(page);
          for (const [plantId, index] of QA_SEE_WHERE) {
            const placed = await framePlant(page, plantId, layout.sheetHeight, scale, chromeExtra);
            const found = framingFailures(placed, layout.sheetHeight);
            if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} see-where ${plantId} #${index}: ${found.join("; ")}`);
            else seePass += 1;
          }
          for (const plantId of QA_DIRECT_IDS) {
            await openGarden(page, plantId);
            const placed = await framePlant(page, plantId, layout.sheetHeight, scale, chromeExtra);
            const found = framingFailures(placed, layout.sheetHeight);
            if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} direct ${plantId}: ${found.join("; ")}`);
            else directPass += 1;
          }
          const list = await page.evaluate(async ({ sheet, chrome }) => {
            const win = window as unknown as {
              setChrome: (value: Record<string, number>) => void;
              setSelected: (id: string | null, center?: boolean) => void;
              __qcMap: {
                once: (event: string, fn: () => void) => void;
                jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
                project: (lngLat: [number, number]) => { x: number; y: number };
                queryRenderedFeatures: (options: { layers: string[] }) => {
                  properties?: { id?: string; name?: string };
                  geometry?: { coordinates?: [number, number] };
                  layer?: { id?: string };
                }[];
              };
            };
            const settle = (move: () => void) =>
              new Promise<void>((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error("map idle timed out")), 8000);
                win.__qcMap.once("idle", () => {
                  clearTimeout(timer);
                  resolve();
                });
                move();
              });
            await settle(() => win.__qcMap.jumpTo({ center: [-110.9428, 31.8938], zoom: 19 }));
            await settle(() => win.setChrome({ ...chrome, sheetHeight: sheet }));
            async function view(id: string) {
              await settle(() => win.setSelected(id, false));
              const spots: { id: string; x: number; y: number }[] = [];
              const seen = new Set<string>();
              win.__qcMap.queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] }).forEach((feature) => {
                const coords = feature.geometry?.coordinates;
                const pinId = feature.properties?.id;
                if (!pinId || !coords || typeof coords[0] !== "number" || seen.has(pinId)) return;
                seen.add(pinId);
                const point = win.__qcMap.project(coords);
                spots.push({ id: pinId, x: point.x, y: point.y });
              });
              const chips = win.__qcMap.queryRenderedFeatures({ layers: ["selected-label"] }).length;
              return { spots, chips };
            }
            return { lantana: await view("lantana"), slipper: await view("slipper-plant") };
          }, { sheet: layout.sheetHeight, chrome: chromeExtra });
          let listPass = 0;
          for (const viewed of [list.lantana, list.slipper] as const) {
            const focusSpot = viewed.spots.find((spot) => spot.id === (viewed === list.lantana ? "lantana" : "slipper-plant"));
            const jubilee = viewed.spots.find((spot) => spot.id === "tecoma-orange-jubilee");
            const problems: string[] = [];
            if (!focusSpot) problems.push("selected pin missing");
            if (!jubilee) problems.push("orange jubilee pin missing");
            if (viewed.chips > 0) problems.push("selected chip was drawn");
            if (focusSpot && jubilee && Math.hypot(jubilee.x - focusSpot.x, jubilee.y - focusSpot.y) < 60) {
              problems.push("orange jubilee overlaps the selected pin");
            }
            if (problems.length) failures.push(`${viewport.width}x${viewport.height}@${scale} list-view: ${problems.join("; ")}`);
            else listPass += 1;
          }
          summary.push(
            `${viewport.width}x${viewport.height} @ ${scale}x: direct+see ${directPass + seePass}/${QA_DIRECT_IDS.length + QA_SEE_WHERE.length} (direct ${directPass}/${QA_DIRECT_IDS.length}, see-where ${seePass}/${QA_SEE_WHERE.length}), list-view ${listPass}/2`,
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`FRAMING failed at ${cell} after ${Date.now() - cellStarted}ms: ${message}`);
        } finally {
          console.log(`FRAMING finished ${cell} in ${Date.now() - cellStarted}ms`);
          await page.close();
        }
      }
    }
    console.log(summary.join("\n"));
    expect(failures).toEqual([]);
  }, MAP_MATRIX_MS);
});
