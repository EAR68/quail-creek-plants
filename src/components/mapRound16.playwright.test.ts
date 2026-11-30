import { createServer } from "node:http";
import { existsSync } from "node:fs";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { plants } from "@/data/catalog";
import { buildMapHtml } from "@/components/mapHtml";
import { PIN_RADIUS } from "@/components/mapPageScript";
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

const LABEL_GAP = 8;
const PIN_SPOTS: [string, number, number][] = [
  ["oj", -110.942689, 31.893806],
  ["sl", -110.942857, 31.893819],
  ["la", -110.942873, 31.893794],
  ["rb", -110.94339, 31.893573],
  ["oc", -110.943424, 31.89368],
];

type Padding = { top: number; right: number; bottom: number; left: number };

const browseChrome = {
  titleTop: 12,
  toolsTop: 140,
  zoomTop: 160,
  zoomHeight: 96,
  rightInset: 8,
  sheetHeight: 0,
  fontScale: 1,
  controlsRight: 227,
  browseControls: 1,
};

const openChrome = {
  ...browseChrome,
  sheetHeight: 386,
  controlsRight: 0,
  browseControls: 0,
};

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

describe("round 16 map blockers", () => {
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

  async function withMap<T>(viewport: { width: number; height: number }, run: (page: Page) => Promise<T>): Promise<T> {
    const page = await openMap(viewport);
    try {
      return await run(page);
    } finally {
      await page.close();
    }
  }

  it("R16-01 Close restores padding and pin screen positions within 2px", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const page = await openMap({ width: 390, height: 844 });
    try {
      const result = await page.evaluate(
        async ({ browse, open, spots }) => {
          const win = window as unknown as {
            setChrome: (chrome: Record<string, number>) => void;
            setSelected: (id: string | null) => void;
            __qcMap: {
              once: (event: string, fn: () => void) => void;
              jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
              zoomIn: (options?: { duration?: number }) => void;
              zoomOut: (options?: { duration?: number }) => void;
              getPadding: () => { top: number; right: number; bottom: number; left: number };
              project: (lngLat: [number, number]) => { x: number; y: number };
              queryRenderedFeatures: (options: { layers: string[] }) => { properties?: { id?: string } }[];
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
          const read = () => {
            const pad = map.getPadding();
            const projected = spots.map(([key, lng, lat]) => {
              const point = map.project([lng, lat]);
              return [key, point.x, point.y] as [string, number, number];
            });
            return {
              pad: { top: pad.top, right: pad.right, bottom: pad.bottom, left: pad.left },
              projected,
            };
          };
          const shift = (
            before: { projected: [string, number, number][] },
            after: { projected: [string, number, number][] },
          ) => {
            let max = 0;
            before.projected.forEach((entry, index) => {
              const next = after.projected[index];
              if (!next) return;
              max = Math.max(max, Math.hypot(entry[1] - next[1], entry[2] - next[2]));
            });
            return max;
          };
          await settle(() => win.setChrome(browse));
          await settle(() => map.jumpTo({ center: [-110.9432, 31.8937], zoom: 19 }));
          const pinId = "lantana";
          const pre = read();
          await settle(() => {
            win.setChrome(open);
            win.setSelected(pinId);
          });
          await settle(() => {
            win.setChrome(browse);
            win.setSelected(null);
          });
          await new Promise((resolve) => setTimeout(resolve, 400));
          const closed = read();
          await settle(() => win.setSelected("red-bird-of-paradise"));
          await settle(() => win.setSelected("ocotillo"));
          await settle(() => {
            win.setChrome(browse);
            win.setSelected(null);
          });
          await new Promise((resolve) => setTimeout(resolve, 400));
          const switched = read();
          await settle(() => map.zoomOut({ duration: 0 }));
          await settle(() => map.zoomIn({ duration: 0 }));
          await new Promise((resolve) => setTimeout(resolve, 300));
          const zoomed = read();
          return {
            pinId,
            prePad: pre.pad,
            closeShift: shift(pre, closed),
            closePad: closed.pad,
            switchShift: shift(pre, switched),
            switchPad: switched.pad,
            zoomShift: shift(pre, zoomed),
            zoomPad: zoomed.pad,
          };
        },
        { browse: browseChrome, open: openChrome, spots: PIN_SPOTS },
      );
      console.log("R16-01", JSON.stringify(result));
      const snap = result as {
        prePad: Padding;
        closePad: Padding;
        switchPad: Padding;
        zoomPad: Padding;
        closeShift: number;
        switchShift: number;
        zoomShift: number;
      };
      expect(snap.prePad.left).toBeGreaterThan(0);
      expect(snap.closePad).toEqual(snap.prePad);
      expect(snap.switchPad).toEqual(snap.prePad);
      expect(snap.zoomPad).toEqual(snap.prePad);
      expect(snap.closeShift).toBeLessThanOrEqual(2);
      expect(snap.switchShift).toBeLessThanOrEqual(2);
      expect(snap.zoomShift).toBeLessThanOrEqual(2);
    } finally {
      await page.close();
    }
  }, 60000);

  it("R17 hides every name label while a plant is selected at 1x, 1.5x, and 2x", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const failures: string[] = [];
    for (const scale of [1, 1.5, 2]) {
      const report = await withMap({ width: 390, height: 844 }, (page) =>
        page.evaluate(async (fontScale) => {
          const win = window as unknown as {
            setChrome: (chrome: Record<string, number>) => void;
            setSelected: (id: string | null) => void;
            __qcMap: {
              once: (event: string, fn: () => void) => void;
              getCanvas: () => { clientWidth: number; clientHeight: number };
              getLayer: (id: string) => unknown;
              queryRenderedFeatures: (
                geometry?: { layers: string[] } | [number, number],
                options?: { layers: string[] },
              ) => { properties?: { id?: string; name?: string }; layer?: { id?: string } }[];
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
          await settle(() => {
            win.setChrome({
              titleTop: 12,
              toolsTop: 12,
              zoomTop: 12,
              zoomHeight: 96,
              rightInset: 8,
              sheetHeight: 386,
              fontScale,
              controlsRight: 0,
              browseControls: 0,
            });
            win.setSelected("lantana");
          });
          await new Promise((resolve) => setTimeout(resolve, 600));
          const layers = ["pin-label", "nearby-label", "selected-label"].filter((layer) => map.getLayer(layer));
          const names = [
            ...new Set(
              map
                .queryRenderedFeatures({ layers })
                .map((feature) => feature.properties?.name || "")
                .filter(Boolean),
            ),
          ];
          const bodies = map.queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] });
          const neighbourIds = [
            ...new Set(bodies.map((feature) => feature.properties?.id || "").filter((id) => id && id !== "lantana")),
          ];
          const access = [...document.querySelectorAll("[aria-label]")].map((node) => node.getAttribute("aria-label") || "");
          const neighbourAccess = access.filter((label) => / spot \d+$/.test(label) && !label.startsWith("Lantana "));
          return { names, neighbours: neighbourIds.length, access: neighbourAccess.length };
        }, scale),
      );
      console.log(`R17-hidden@${scale}`, JSON.stringify(report));
      if (report.names.length) failures.push(`${scale}x labels still drawn: ${report.names.join(" / ")}`);
      if (report.neighbours < 1) failures.push(`${scale}x neighbour pins are not drawn`);
      if (report.access < 1) failures.push(`${scale}x neighbour pins lost their spot name`);
    }
    expect(failures).toEqual([]);
  }, 90000);

  it("R17-01 keeps Ocotillo labeled and drops longer neighbor names as text grows", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const viewports = [
      { width: 390, height: 844 },
      { width: 360, height: 780 },
    ];
    const scales = [1, 1.5, 2];
    const failures: string[] = [];
    for (const viewport of viewports) {
      for (const scale of scales) {
        const report = await withMap(viewport, (page) =>
          page.evaluate(async (fontScale) => {
            const win = window as unknown as {
              setChrome: (chrome: Record<string, number>) => void;
              __qcMap: {
                once: (event: string, fn: () => void) => void;
                jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
                getLayer: (id: string) => unknown;
                project: (lngLat: [number, number]) => { x: number; y: number };
                queryRenderedFeatures: (options: { layers: string[] }) => { properties?: { name?: string; hide?: number } }[];
                getSource: (id: string) => {
                  serialize?: () => {
                    data?: { features?: { properties?: { name?: string; hide?: number }; geometry?: { coordinates?: [number, number] } }[] };
                  };
                };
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
            // Same chrome the app sends after layout: toolsTop is the control
            // stack bottom, not the camera's padded inset.
            await settle(() =>
              win.setChrome({
                titleTop: 12,
                toolsTop: 132,
                zoomTop: 12,
                zoomHeight: 96,
                rightInset: 8,
                sheetHeight: 0,
                fontScale,
                controlsRight: 227,
                browseControls: 1,
              }),
            );
            await settle(() => map.jumpTo({ center: [-110.9432, 31.8934], zoom: 19 }));
            await new Promise((resolve) => setTimeout(resolve, 700));
            const layers = ["pin-label", "nearby-label"].filter((layer) => map.getLayer(layer));
            const names = [
              ...new Set(
                map
                  .queryRenderedFeatures({ layers })
                  .map((feature) => feature.properties?.name || "")
                  .filter(Boolean),
              ),
            ];
            const features = map.getSource("plants").serialize?.().data?.features || [];
            const placed = features
              .filter((feature) => {
                const name = feature.properties?.name || "";
                return name.startsWith("Ocotillo") || name.startsWith("Red Bird");
              })
              .map((feature) => {
                const coords = feature.geometry?.coordinates;
                const point = coords ? map.project(coords) : { x: -1, y: -1 };
                return {
                  name: feature.properties?.name,
                  hide: feature.properties?.hide,
                  x: Math.round(point.x),
                  y: Math.round(point.y),
                };
              });
            return { names, placed };
          }, scale),
        );
        const label = `${viewport.width}x${viewport.height}@${scale}`;
        console.log(`R17-01 ${label}`, JSON.stringify(report));
        // Live Oak, Fishhook Barrel, and Engelmann now sit on this spot with
        // Ocotillo. Red Bird stays unlabeled. Ocotillo and Live Oak fit at
        // every size. Fishhook fits only at 1x. Engelmann fits on the 390
        // phone and not on the 360 phone.
        const drawn = (name: string) => report.names.some((item) => item.startsWith(name));
        const expectName = (name: string, present: boolean) => {
          if (drawn(name) !== present) failures.push(`${label} ${present ? "missing" : "still shows"} ${name}`);
        };
        expectName("Ocotillo", true);
        expectName("Live Oak", true);
        expectName("Red Bird of Paradise", false);
        expectName("Fishhook Barrel Cactus", scale === 1);
        expectName("Engelmann's Prickly Pear", viewport.width === 390);
      }
    }
    expect(failures).toEqual([]);
  }, 120000);

  it("R17 browse labels sit 8dp beside their own pin and never borrow another", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    const report = await withMap({ width: 390, height: 844 }, (page) =>
      page.evaluate(async ({ gap, iconRadius }) => {
        const win = window as unknown as {
          setChrome: (chrome: Record<string, number>) => void;
          __qcMap: {
            once: (event: string, fn: () => void) => void;
            jumpTo: (camera: { center: [number, number]; zoom: number }) => void;
            getCanvas: () => { clientWidth: number; clientHeight: number };
            getLayer: (id: string) => unknown;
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
        await settle(() =>
          win.setChrome({
            titleTop: 12,
            toolsTop: 140,
            zoomTop: 160,
            zoomHeight: 96,
            rightInset: 8,
            sheetHeight: 0,
            fontScale: 1,
            controlsRight: 227,
            browseControls: 1,
          }),
        );
        await settle(() => map.jumpTo({ center: [-110.94305, 31.89375], zoom: 19.2 }));
        await new Promise((resolve) => setTimeout(resolve, 800));
        const canvas = map.getCanvas();
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;
        const layers = ["pin-label", "nearby-label"].filter((layer) => map.getLayer(layer));
        const boxes: Record<string, [number, number, number, number]> = {};
        for (let y = 0; y < height; y += 2) {
          for (let x = 0; x < width; x += 2) {
            map.queryRenderedFeatures([x, y], { layers }).forEach((feature) => {
              const name = feature.properties?.name || "";
              if (!name) return;
              const box = boxes[name] || (boxes[name] = [x, y, x, y]);
              box[0] = Math.min(box[0], x);
              box[1] = Math.min(box[1], y);
              box[2] = Math.max(box[2], x);
              box[3] = Math.max(box[3], y);
            });
          }
        }
        const source = (
          map as unknown as {
            getSource: (id: string) => {
              serialize?: () => { data?: { features?: { properties?: { name?: string }; geometry?: { coordinates?: [number, number] } }[] } };
            };
          }
        ).getSource("plants");
        const pins = (source.serialize?.().data?.features || [])
          .map((feature) => {
            const coords = feature.geometry?.coordinates;
            const name = feature.properties?.name;
            if (!coords || !name) return null;
            const point = map.project(coords);
            return { name, x: point.x, y: point.y };
          })
          .filter((pin): pin is { name: string; x: number; y: number } => Boolean(pin));
        const distance = (box: [number, number, number, number], pin: { x: number; y: number }) =>
          Math.hypot(Math.max(box[0] - pin.x, 0, pin.x - box[2]), Math.max(box[1] - pin.y, 0, pin.y - box[3]));
        const rows = Object.entries(boxes).map(([name, box]) => {
          const own = pins.find((pin) => pin.name === name);
          if (!own) return { name, missing: true };
          const dOwn = distance(box, own);
          const other = pins
            .filter((pin) => pin.name !== name)
            .map((pin) => distance(box, pin))
            .sort((a, b) => a - b)[0];
          const midY = (box[1] + box[3]) / 2;
          const truncated = name.endsWith("...") || name.endsWith("…");
          return {
            name,
            dOwn: Math.round(dOwn),
            gap: Math.round(dOwn - iconRadius),
            other: other == null ? null : Math.round(other),
            midDy: Math.round(Math.abs(midY - own.y)),
            beside: box[2] < own.x - iconRadius + 2 || box[0] > own.x + iconRadius - 2,
            truncated,
          };
        });
        return { count: rows.length, rows };
      }, { gap: LABEL_GAP, iconRadius: PIN_RADIUS }),
    );
    console.log("R17-browse", JSON.stringify(report));
    expect(report.count).toBeGreaterThan(0);
    const problems = report.rows.filter((row) => {
      if ("missing" in row && row.missing) return true;
      if (!("gap" in row) || row.gap == null || row.dOwn == null) return true;
      const borrowed = row.other != null && row.other < row.dOwn;
      const gapOff = Math.abs(row.gap - LABEL_GAP) > 4;
      const drifted = (row.midDy ?? 99) > 8 || row.beside === false;
      return borrowed || gapOff || drifted || row.truncated === true;
    });
    expect(problems).toEqual([]);
  }, 60000);

  it("R16-02 switching pins moves focus to Close", async (ctx) => {
    if (!browser) {
      ctx.skip();
      return;
    }
    let expoUp = false;
    try {
      const response = await fetch("http://127.0.0.1:8081/map");
      expoUp = response.ok;
    } catch {
      expoUp = false;
    }
    if (!expoUp) {
      ctx.skip();
      return;
    }
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    try {
      await page.goto("http://127.0.0.1:8081/map", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("iframe");
      let mapFrame = page.frames().find((item) => item !== page.mainFrame());
      for (let attempt = 0; attempt < 50; attempt += 1) {
        mapFrame = page.frames().find((item) => item !== page.mainFrame());
        if (mapFrame) {
          const ready = await mapFrame
            .evaluate(() => {
              const map = (window as unknown as { __qcMap?: { loaded: () => boolean; getLayer: (id: string) => unknown } }).__qcMap;
              return Boolean(map && map.loaded() && map.getLayer("pin-body"));
            })
            .catch(() => false);
          if (ready) break;
        }
        await page.waitForTimeout(200);
      }
      if (!mapFrame) throw new Error("no map frame");
      await mapFrame.evaluate(() => {
        const map = (window as unknown as { __qcMap: { jumpTo: (camera: { center: [number, number]; zoom: number }) => void } }).__qcMap;
        map.jumpTo({ center: [-110.9434, 31.89363], zoom: 19.2 });
      });
      await page.waitForTimeout(1200);
      const tapPin = async (id: string) => {
        const point = await mapFrame.evaluate((pinId) => {
          const map = (window as unknown as {
            __qcMap: {
              project: (lngLat: [number, number]) => { x: number; y: number };
              queryRenderedFeatures: (options: { layers: string[] }) => {
                properties?: { id?: string };
                geometry?: { coordinates?: [number, number] };
              }[];
            };
          }).__qcMap;
          const hit = map
            .queryRenderedFeatures({ layers: ["pin-body", "nearby-body", "selected-body"] })
            .find((feature) => feature.properties?.id === pinId);
          const coords = hit?.geometry?.coordinates;
          if (!coords) return null;
          const projected = map.project(coords);
          return { x: projected.x, y: projected.y };
        }, id);
        if (!point) return false;
        const box = await page.locator("iframe").boundingBox();
        if (!box) return false;
        await page.mouse.click(box.x + point.x, box.y + point.y);
        return true;
      };
      const active = () =>
        page.evaluate(() => {
          const node = document.activeElement;
          if (!node) return "";
          return (node.getAttribute("aria-label") || node.tagName || "").trim();
        });
      expect(await tapPin("red-bird-of-paradise")).toBe(true);
      await page.waitForTimeout(800);
      expect(await active()).toBe("Close preview");
      expect(await tapPin("ocotillo")).toBe(true);
      await page.waitForTimeout(1500);
      const switched = await active();
      console.log("R16-02 active after switch", switched);
      expect(switched).toBe("Close preview");
      await page.getByRole("button", { name: /Close/ }).first().click();
      await page.waitForTimeout(800);
      expect(await active()).toBe("Center on me");
    } finally {
      await page.close();
    }
  }, 90000);
});
