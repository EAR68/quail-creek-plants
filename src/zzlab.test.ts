import { createServer } from "node:http"; import { appendFileSync } from "node:fs";
import { chromium } from "playwright-core"; import { it } from "vitest";
import { buildMapHtml } from "@/components/mapHtml";
it("lab", async () => {
  const name = "Orange Jubilee (Orange Bells)";
  const pins = [
    { id: "tecoma-orange-jubilee", name, number: 1, latitude: 31.893806, longitude: -110.942689, color: "#2F5D3A", glyph: "🌼" },
    { id: "tecoma-orange-jubilee", name, number: 2, latitude: 31.893887, longitude: -110.942415, color: "#2F5D3A", glyph: "🌼" },
    { id: "ocotillo", name: "Ocotillo", number: 1, latitude: 31.89368, longitude: -110.94342, color: "#2F5D3A", glyph: "🌵" },
  ];
  const html = buildMapHtml(pins as never);
  const server = createServer((_q, r) => { r.writeHead(200, { "content-type": "text/html" }); r.end(html); });
  await new Promise<void>((res) => server.listen(0, "127.0.0.1", res));
  const port = (server.address() as { port: number }).port;
  const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 411, height: 707 }, deviceScaleFactor: 1 });
  await p.addInitScript(() => { const w = window as any; w.__posts = []; w.ReactNativeWebView = { postMessage: (t: string) => w.__posts.push(JSON.parse(t)) }; });
  await p.goto(`http://127.0.0.1:${port}/`);
  await p.waitForFunction(() => (window as any).__posts.some((e: any) => e.type === "tiles-ready"), undefined, { timeout: 30000 });
  await p.evaluate(() => (window as any).setSelected("tecoma-orange-jubilee", null, 2));
  await p.waitForTimeout(2500);
  for (const z of [18, 18.5, 19]) {
    await p.evaluate((z) => (window as any).__qcMap.jumpTo({ center: [-110.94255, 31.89385], zoom: z }), z);
    await p.waitForTimeout(1200);
    const info = await p.evaluate(() => { const m = (window as any).__qcMap; return ["selected-label", "pin-label"].map((id) => id + ":" + m.queryRenderedFeatures({ layers: [id] }).map((f: any) => (f.properties.name || "") + "#" + (f.properties.number ?? "") ).join("|")); });
    appendFileSync("/tmp/lab.out", z + " " + JSON.stringify(info) + "\n");
    await p.screenshot({ path: `/tmp/lab-sel-z${z}.png` });
  }
  await b.close(); server.close();
}, 120000);
