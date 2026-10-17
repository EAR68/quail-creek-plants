import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";

import { chromium, type CDPSession, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildMapHtml, type MapPinInput } from "@/components/mapHtml";
import { mapPadding } from "@/components/safeInset";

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

type PinScreen = { id: string; name: string; x: number; y: number };

mkdirSync("/opt/cursor/artifacts", { recursive: true });

describe("map pins stay on the ground", () => {
  let server: ReturnType<typeof createServer>;
  let url = "";
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  let page: Page;
  const warnings: string[] = [];

  beforeAll(async () => {
    const html = buildMapHtml(pins);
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
    browser = await chromium.launch({
      executablePath: "/usr/local/bin/google-chrome",
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-dev-shm-usage",
        "--enable-unsafe-swiftshader",
        "--use-gl=angle",
        "--use-angle=swiftshader",
        "--enable-webgl",
        "--ignore-gpu-blocklist",
      ],
    });
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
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

  it("moves every pin by the pan and keeps a long touch drag going", async () => {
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
    expect(before.map((pin) => pin.id).sort()).toEqual(["lantana", "red-bird", "yucca"]);
    await page.screenshot({ path: "/opt/cursor/artifacts/map-gl-before-pan.png" });

    const panX = -70;
    const panY = 40;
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
    await page.screenshot({ path: "/opt/cursor/artifacts/map-gl-after-pan.png" });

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
    await page.screenshot({ path: "/opt/cursor/artifacts/map-gl-after-touch.png" });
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
    expect(placed.pad).toEqual(mapPadding({ titleTop: 52, zoomTop: 184, rightInset: 8 }));
    expect(warnings.filter((text) => text.includes("Expected value to be of type number"))).toEqual([]);
    expect(placed.spots.length).toBe(3);
    placed.spots.forEach((spot) => {
      expect(spot.x).toBeGreaterThanOrEqual(placed.pad.left - 4);
      expect(spot.x).toBeLessThanOrEqual(placed.width - placed.pad.right + 4);
      expect(spot.y).toBeGreaterThanOrEqual(placed.pad.top - 4);
      expect(spot.y).toBeLessThanOrEqual(placed.height - placed.pad.bottom + 4);
    });
    await page.screenshot({ path: "/opt/cursor/artifacts/map-gl-padded.png" });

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
      const selectedWidth = map.__qcMap.getLayoutProperty("selected-label", "text-max-width");
      const names = map.__qcMap
        .queryRenderedFeatures({ layers: ["selected-label", "pin-label"] })
        .map((feature) => feature.properties?.name || "");
      return { maxWidth, overlap, selectedWidth, names };
    });
    console.log("LABEL", JSON.stringify(label));
    writeFileSync(
      "/opt/cursor/artifacts/map-gl-proof.json",
      JSON.stringify({ deltas, touch: { fixed, mid, end, midShift, endShift }, placed, label }, null, 2),
    );
    expect(label.maxWidth).toBe(9);
    expect(label.selectedWidth).toBe(9);
    expect(label.overlap).toBe(false);
    expect(label.names).toContain("Red Bird of Paradise (Pride of Barbados)");
    expect(label.names.join(" ")).not.toContain("...");
    await page.screenshot({ path: "/opt/cursor/artifacts/map-gl-label.png" });
  }, 40000);
});
