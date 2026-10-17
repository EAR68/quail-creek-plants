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
import { focusedMapLayout, plantCardFit, plantCardMaxHeight } from "@/components/plantCard";
import { controlStackBottom, toolRowLayout } from "@/components/toolRow";
import { mapChrome, mapControlRects, mapPadding, type ControlRect } from "@/components/safeInset";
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
  let server: ReturnType<typeof createServer>;
  let url = "";
  let browser: Browser | null = null;
  let page: Page;
  const warnings: string[] = [];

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
    const pages: Record<string, string> = {
      "/": buildMapHtml(pins),
      "/colocated": buildMapHtml(stacked),
      "/map": buildMapHtml(garden),
    };
    server = createServer((req, res) => {
      const path = (req.url || "/").split("?")[0] || "/";
      const html = pages[path] ?? pages["/"];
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
    if (!browser) {
      console.warn("Skipping map canvas checks: no Chromium browser is installed.");
      return;
    }
    page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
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
      return new Promise<void>((resolve) => {
        map.once("idle", resolve);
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
  }, 45000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve, reject) => {
      if (!server) resolve();
      else server.close((err) => (err ? reject(err) : resolve()));
    });
  });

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

    const before = await readPins();
    const milestones = await page.evaluate(
      () => (window as unknown as { __qcMilestones?: string[] }).__qcMilestones || [],
    );
    expect(milestones).toContain("map-loaded");
    expect(before.map((pin) => pin.id).sort()).toEqual(["lantana", "red-bird", "yucca"]);
    const iconPixels = await page.evaluate(() => {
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
        return new Promise<void>((resolve) => {
          map.once("idle", resolve);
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

    await page.evaluate(() => {
      const win = window as unknown as {
        setChrome: (chrome: Record<string, number>) => void;
        __qcMap: { once: (event: string, fn: () => void) => void };
      };
      return new Promise<void>((resolve) => {
        win.__qcMap.once("idle", resolve);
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
          getContainer: () => { getBoundingClientRect: () => { width: number; height: number } };
          project: (lngLat: [number, number]) => { x: number; y: number };
          queryRenderedFeatures: (options: { layers: string[] }) => {
            properties?: { id?: string };
            geometry?: { coordinates?: [number, number] };
          }[];
        };
      }).__qcMap;
      const pad = map.getPadding();
      const box = map.getContainer().getBoundingClientRect();
      const seen = new Set<string>();
      const spots: { id: string; x: number; y: number }[] = [];
      map.queryRenderedFeatures({ layers: ["pin-body"] }).forEach((feature) => {
        const id = feature.properties?.id;
        const coords = feature.geometry?.coordinates;
        if (!id || !coords || seen.has(id)) return;
        seen.add(id);
        const point = map.project(coords);
        spots.push({ id, x: point.x, y: point.y });
      });
      return { pad, width: box.width, height: box.height, spots };
    });
    console.log("PADDING", JSON.stringify(placed));
    expect(placed.pad).toEqual(
      mapPadding({ titleTop: 52, toolsTop: 124, zoomTop: 184, rightInset: 8 }),
    );
    expect(warnings.filter((text) => text.includes("Expected value to be of type number"))).toEqual([]);
    expect(warnings.filter((text) => text.includes("could not be loaded"))).toEqual([]);
    expect(placed.spots.length).toBe(3);
    placed.spots.forEach((spot) => {
      expect(spot.x).toBeGreaterThanOrEqual(placed.pad.left - 4);
      expect(spot.x).toBeLessThanOrEqual(placed.width - placed.pad.right + 4);
      expect(spot.y).toBeGreaterThanOrEqual(placed.pad.top - 4);
      expect(spot.y).toBeLessThanOrEqual(placed.height - placed.pad.bottom + 4);
    });
    await page.screenshot({ path: join(shots, "map-gl-padded.png") });
    keepShot("map-gl-padded.png");

    const label = await page.evaluate(async () => {
      const map = (window as unknown as {
        setSelected: (id: string) => void;
        __qcMap: {
          once: (event: string, fn: () => void) => void;
          getLayoutProperty: (layer: string, name: string) => unknown;
          queryRenderedFeatures: (options: { layers: string[] }) => { properties?: { name?: string } }[];
        };
      });
      map.setSelected("red-bird");
      await new Promise<void>((resolve) => {
        map.__qcMap.once("idle", resolve);
      });
      const maxWidth = map.__qcMap.getLayoutProperty("pin-label", "text-max-width");
      const overlap = map.__qcMap.getLayoutProperty("pin-label", "text-allow-overlap");
      const anchors = map.__qcMap.getLayoutProperty("pin-label", "text-anchor");
      const iconOverlap = map.__qcMap.getLayoutProperty("pin-icon", "icon-allow-overlap");
      const selectedWidth = map.__qcMap.getLayoutProperty("selected-label", "text-max-width");
      const names = map.__qcMap
        .queryRenderedFeatures({ layers: ["selected-label", "pin-label"] })
        .map((feature) => feature.properties?.name || "");
      return { maxWidth, overlap, anchors, iconOverlap, selectedWidth, names };
    });
    console.log("LABEL", JSON.stringify(label));
    writeFileSync(
      join(shots, "map-gl-proof.json"),
      JSON.stringify({ deltas, touch: { fixed, mid, end, midShift, endShift }, placed, label }, null, 2),
    );
    expect(label.maxWidth).toBe(9);
    expect(label.selectedWidth).toBe(9);
    expect(label.overlap).toBe(false);
    expect(label.iconOverlap).toBe(true);
    expect(JSON.stringify(label.anchors)).toContain("anchor");
    expect(label.names).toContain("Red Bird of Paradise (Pride of Barbados)");
    expect(label.names.join(" ")).not.toContain("...");
    await page.screenshot({ path: join(shots, "map-gl-label.png") });
    keepShot("map-gl-label.png");
    expect(pinIcons.cactus.rgb[1]).toBeGreaterThan(pinIcons.cactus.rgb[0]);
  }, 40000);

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
      return new Promise<number[]>((resolve) => {
        map.once("idle", () => {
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
  }, 40000);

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
      return new Promise<{ zoom: number; x: number; y: number; count: number }>((resolve) => {
        map.once("idle", () => {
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
  }, 40000);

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
      const idle = () => new Promise<void>((resolve) => map.once("idle", resolve));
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
  }, 40000);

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
      return new Promise<{ zoom: number; x: number; y: number; count: number }>((resolve) => {
        map.once("idle", () => {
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
  }, 40000);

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
  }, 40000);

  async function openGarden(focus: Page, plantId?: string) {
    const target = plantId ? `${url}map?plant=${plantId}` : `${url}map`;
    await focus.goto(target, { waitUntil: "load" });
    await focus.waitForFunction(
      () => {
        const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
        return Boolean(map && map.loaded() && map.getLayer("pin-body") && map.getLayer("selected-label"));
      },
      undefined,
      { timeout: 30000 },
    );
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
          new Promise<void>((resolve) => {
            win.__qcMap.once("idle", resolve);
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

  function framingFailures(
    placed: Awaited<ReturnType<typeof framePlant>>,
    sheetHeight: number,
  ): string[] {
    const chrome = mapChrome(0);
    const rects = mapControlRects(chrome, { width: placed.width, height: placed.height }, sheetHeight);
    const card = rects.find((rect) => rect.name === "sheet");
    const failures: string[] = [];
    const overlaps = (box: { left: number; top: number; right: number; bottom: number }, rect: ControlRect) =>
      box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
    const centerBox = 22;
    placed.spots.forEach((spot) => {
      rects.forEach((rect) => {
        const near =
          spot.x >= rect.left - centerBox &&
          spot.x <= rect.right + centerBox &&
          spot.y >= rect.top - centerBox &&
          spot.y <= rect.bottom + centerBox;
        if (near) failures.push(`${spot.name} center in ${rect.name}`);
      });
    });
    if (!card) failures.push("missing card rect");
    placed.labels.forEach((label) => {
      if (label.layer === "selected-label" && !label.found) failures.push(`${label.name} label was not drawn`);
      if (!label.found || !card) return;
      if (overlaps(label, card)) failures.push(`${label.name} label intersects the card`);
    });
    const controls = rects.filter((rect) => rect.name !== "sheet");
    placed.labels.forEach((label) => {
      if (label.layer !== "selected-label" || !label.found) return;
      controls.forEach((rect) => {
        if (overlaps(label, rect)) failures.push(`${label.name} label intersects ${rect.name}`);
      });
    });
    const selectedLabel = placed.labels.find((label) => label.layer === "selected-label" && label.found);
    if (selectedLabel && placed.selected) {
      placed.spots.forEach((spot) => {
        if (Math.hypot(spot.x - placed.selected!.x, spot.y - placed.selected!.y) < 8) return;
        const underChip =
          spot.x >= selectedLabel.left - PIN_RADIUS &&
          spot.x <= selectedLabel.right + PIN_RADIUS &&
          spot.y >= selectedLabel.top - PIN_RADIUS &&
          spot.y <= selectedLabel.bottom + PIN_RADIUS;
        if (underChip) failures.push(`${spot.name} is under the selected chip`);
      });
      if (selectedLabel.left < 24 || selectedLabel.right > placed.width - 24) {
        failures.push("selected chip leaves the side margin");
      }
      if (selectedLabel.bottom > placed.height - 24) {
        failures.push("selected chip leaves the bottom margin");
      }
    }
    if (placed.selected) {
      const selected = placed.selected;
      placed.clusters.forEach((cluster) => {
        const distance = Math.hypot(cluster.x - selected.x, cluster.y - selected.y);
        if (distance < PIN_RADIUS + SELECTED_PIN_RADIUS) {
          failures.push(`cluster overlaps the selected pin (${Math.round(distance)}px)`);
        }
      });
      placed.spots.forEach((spot) => {
        if (/^\d+$/.test(spot.name)) return;
        const distance = Math.hypot(spot.x - selected.x, spot.y - selected.y);
        if (distance > 0 && distance < PIN_RADIUS + SELECTED_PIN_RADIUS) {
          failures.push(`${spot.name} overlaps the selected pin (${Math.round(distance)}px)`);
        }
      });
    } else {
      failures.push("selected pin was not drawn");
    }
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
  }, 180000);

  it("frames every plant above a card capped at half the screen at 200% text", async (ctx) => {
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
  }, 180000);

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
      const controlsBottom = controlStackBottom(viewport.width, scale);
      const fit = plantCardFit(viewport.height, { fontScale: scale, controlsBottom });
      const cap = fit.sheetHeight;
      expect(cap).toBeGreaterThan(0);
      expect(cap).toBeLessThanOrEqual(viewport.height);
      expect(viewport.height - cap).toBeGreaterThanOrEqual(0);
      const chromeExtra = {
        titleTop: 0,
        zoomTop: 0,
        toolsTop: controlsBottom,
      };
      try {
        await openGarden(focus);
        if (fit.pinFits) {
          for (const plant of plants) {
            const placed = await framePlant(focus, plant.id, cap, scale, chromeExtra);
            const found = framingFailures(placed, cap).filter((failure) => /card|padding|selected pin/.test(failure));
            if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} ${plant.id}: ${found.join("; ")}`);
          }
        }
      } finally {
        await focus.close();
      }
    }
    }
    expect(failures).toEqual([]);
  }, 180000);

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
      const column = toolRowLayout(2, viewport.width).panelWidth;
      const focus = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      const chromeExtra = {
        titleTop: 0,
        zoomTop: 0,
        toolsTop: layout.controlsBottom,
        fontScale: 2,
        controlsRight: 16 + column,
      };
      try {
        await openGarden(focus);
        for (const plant of plants) {
          const placed = await framePlant(focus, plant.id, layout.sheetHeight, 2, chromeExtra);
          const cardTop = viewport.height - layout.sheetHeight;
          const pin = placed.selected;
          if (!pin) {
            failures.push(`${viewport.width}x${viewport.height} ${plant.id}: selected pin was not drawn`);
            continue;
          }
          if (pin.y < layout.controlsBottom + 24) {
            failures.push(`${viewport.width}x${viewport.height} ${plant.id}: pin ${Math.round(pin.y)} is under the controls`);
          }
          if (pin.y > cardTop - 24) {
            failures.push(`${viewport.width}x${viewport.height} ${plant.id}: pin ${Math.round(pin.y)} is under the card`);
          }
          const label = placed.labels.find((item) => item.layer === "selected-label" && item.name === plant.commonName);
          if (!label?.found) {
            failures.push(`${viewport.width}x${viewport.height} ${plant.id}: label was not drawn`);
            continue;
          }
          const overControls =
            label.left < chromeExtra.controlsRight &&
            label.right > 16 &&
            label.top < layout.controlsBottom &&
            label.bottom > 0;
          if (overControls || label.top < layout.controlsBottom + 24 && label.left < chromeExtra.controlsRight) {
            failures.push(`${viewport.width}x${viewport.height} ${plant.id}: label overlaps the controls`);
          }
          if (label.bottom > cardTop - 24) {
            failures.push(
              `${viewport.width}x${viewport.height} ${plant.id}: label overlaps the card ` +
                `box=${Math.round(label.left)},${Math.round(label.top)},${Math.round(label.right)},${Math.round(label.bottom)} ` +
                `pin=${Math.round(pin.x)},${Math.round(pin.y)} cardTop=${Math.round(cardTop)} zoom=${placed.zoom.toFixed(2)} ` +
                `pad=${Math.round(placed.padding.top)},${Math.round(placed.padding.right)},${Math.round(placed.padding.bottom)},${Math.round(placed.padding.left)}`,
            );
          }
        }
      } finally {
        await focus.close();
      }
    }
    expect(failures).toEqual([]);
  }, 180000);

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
          new Promise<void>((resolve) => {
            win.__qcMap.once("idle", resolve);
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
  }, 60000);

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
        const layout = focusedMapLayout(viewport.width, viewport.height, scale);
        const column = toolRowLayout(scale, viewport.width).panelWidth;
        const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
        const chromeExtra = {
          titleTop: 0,
          zoomTop: 0,
          toolsTop: layout.controlsBottom,
          fontScale: scale,
          controlsRight: 16 + column,
        };
        let directPass = 0;
        let seePass = 0;
        try {
          await openGarden(page);
          for (const plant of plants) {
            const placed = await framePlant(page, plant.id, layout.sheetHeight, scale, chromeExtra);
            const found = framingFailures(placed, layout.sheetHeight);
            if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} see-where ${plant.id}: ${found.join("; ")}`);
            else seePass += 1;
          }
          for (const plant of plants) {
            await openGarden(page, plant.id);
            const placed = await framePlant(page, plant.id, layout.sheetHeight, scale, chromeExtra);
            const found = framingFailures(placed, layout.sheetHeight);
            if (found.length) failures.push(`${viewport.width}x${viewport.height}@${scale} direct ${plant.id}: ${found.join("; ")}`);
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
              new Promise<void>((resolve) => {
                win.__qcMap.once("idle", resolve);
                move();
              });
            await settle(() => win.__qcMap.jumpTo({ center: [-110.9428, 31.8938], zoom: 19 }));
            await settle(() => win.setChrome({ ...chrome, sheetHeight: sheet }));
            await settle(() => win.setSelected("lantana", false));
            const spots: { id: string; layer: string; x: number; y: number }[] = [];
            win.__qcMap.queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] }).forEach((feature) => {
              const coords = feature.geometry?.coordinates;
              const id = feature.properties?.id;
              if (!id || !coords || typeof coords[0] !== "number") return;
              const point = win.__qcMap.project(coords);
              spots.push({ id, layer: feature.layer?.id || "", x: point.x, y: point.y });
            });
            return spots;
          }, { sheet: layout.sheetHeight, chrome: chromeExtra });
          const lantana = list.find((spot) => spot.id === "lantana");
          const jubilee = list.find((spot) => spot.id === "tecoma-orange-jubilee");
          const slipper = list.find((spot) => spot.id === "slipper-plant");
          if (!lantana || !jubilee) {
            failures.push(`${viewport.width}x${viewport.height}@${scale} list-view: missing lantana or orange jubilee`);
          } else if (Math.hypot(jubilee.x - lantana.x, jubilee.y - lantana.y) < 60) {
            failures.push(`${viewport.width}x${viewport.height}@${scale} list-view: orange jubilee overlaps lantana`);
          }
          if (lantana && slipper && Math.hypot(slipper.x - lantana.x, slipper.y - lantana.y) < 60) {
            failures.push(`${viewport.width}x${viewport.height}@${scale} list-view: slipper overlaps lantana`);
          }
        } finally {
          await page.close();
        }
        summary.push(
          `${viewport.width}x${viewport.height} @ ${scale}x: ${directPass + seePass}/${plants.length * 2} (direct ${directPass}/${plants.length}, see-where ${seePass}/${plants.length})`,
        );
      }
    }
    console.log(summary.join("\n"));
    expect(failures).toEqual([]);
  }, 600000);
});
