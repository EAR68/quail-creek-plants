import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { OWNER_OK_HINT, TOO_FAR_BODY, TOO_FAR_TITLE, YARD_PHOTO_REMINDER, YARD_TOGGLE_LABEL } from "@/data/addPlantHere";

const artifacts = "/opt/cursor/artifacts";

function page(scale: number, mode: "off" | "on" | "unchecked" | "far"): string {
  const font = Math.round(18 * Math.min(scale, 1.5));
  const label = Math.round(18 * scale);
  const yard = mode === "on" || mode === "unchecked";
  const owner = mode === "on";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body { margin: 0; background: #d7cbb8; font-family: sans-serif; color: #1F1A17; }
    .phone { width: 390px; background: #c5d4c4; }
    .bar { background: #1E5A85; color: white; min-height: ${Math.round(56 * Math.min(scale, 1.5))}px; display: flex; align-items: flex-start; justify-content: space-between; padding: 8px 12px; font-size: ${font}px; font-weight: 700; }
    .done { background: white; color: #1E5A85; min-height: 56px; padding: 8px 16px; border-radius: 12px; }
    .map { height: 160px; }
    .panel { background: #F7EFE2; }
    .scroll { padding: 12px; display: flex; flex-direction: column; gap: 8px; font-size: ${font}px; }
    .title { font-size: ${Math.round(21 * Math.min(scale, 1.5))}px; font-weight: 700; }
    .arrows { display: flex; gap: 8px; }
    .pad { min-width: 64px; min-height: 64px; background: #1E5A85; color: white; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex: 1; }
    .steps { display: flex; gap: 8px; }
    .step { min-height: 56px; flex: 1; border: 2px solid #1F1A17; border-radius: 12px; background: white; display: flex; align-items: center; justify-content: center; }
    .step.on { background: #1E5A85; color: white; }
    .loc { min-height: 56px; border: 2px solid #1E5A85; border-radius: 12px; background: white; color: #1E5A85; display: flex; align-items: center; justify-content: center; font-weight: 700; }
    .toggle { min-height: 56px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; font-size: ${label}px; }
    .switch { min-width: 72px; text-align: center; }
    .indent { margin-left: 16px; display: flex; flex-direction: column; gap: 8px; font-size: ${label}px; }
    .check { min-height: 56px; display: flex; align-items: center; gap: 12px; }
    .box { width: 24px; height: 24px; border: 2px solid #1F1A17; border-radius: 4px; background: ${owner ? "#2F5D3A" : "white"}; color: white; display: flex; align-items: center; justify-content: center; }
    .hint { color: #4A4038; }
    .error { background: white; border: 4px solid #A3402A; border-radius: 12px; padding: 12px; margin: 0 12px 8px; }
    .footer { border-top: 1px solid #C9B89C; padding: 8px 12px; font-size: ${font}px; }
    .actions { display: flex; gap: 8px; padding: 8px 12px 16px; }
    button { min-height: 56px; flex: 1; border-radius: 12px; font-size: ${font}px; font-weight: 700; }
    .cancel { background: white; border: 2px solid #1F1A17; }
    .next { background: ${mode === "far" ? "#EADBC2" : "#2F5D3A"}; color: ${mode === "far" ? "#544A42" : "white"}; border: 0; }
  </style></head><body><div class="phone">
    <div class="bar"><span>FIELD CHECK MODE</span><span class="done">Done</span></div>
    <div class="map"></div>
    <div class="panel">
      <div class="scroll">
        <div class="title">New spot: Ocotillo</div>
        <div class="arrows"><div class="pad">Left</div><div class="pad">Up</div><div class="pad">Down</div><div class="pad">Right</div></div>
        <div>${scale >= 1.5 ? "Pin stays in the center." : "Drag the map or use the arrows. The pin stays in the center."}</div>
        <div>GPS accuracy ±6 m</div>
        <div class="steps"><div class="step">1 m</div><div class="step on">5 m</div><div class="step">20 m</div></div>
        <div class="loc">◎ Use my current location</div>
        <div class="toggle"><span>${YARD_TOGGLE_LABEL}</span><span class="switch">${yard ? "On" : "Off"}<br>${yard ? "●" : "○"}</span></div>
        ${yard ? `<div class="indent"><div class="check"><span class="box">${owner ? "✓" : ""}</span><span>Owner said OK</span></div>${owner ? "" : `<div class="hint">${OWNER_OK_HINT}</div>`}<div>ⓘ ${YARD_PHOTO_REMINDER}</div></div>` : ""}
      </div>
      <div class="footer">Pin here · GPS accuracy ±6 m</div>
      ${mode === "far" ? `<div class="error"><strong>⚠ ${TOO_FAR_TITLE}</strong><p>${TOO_FAR_BODY}</p><div class="loc">◎ Use my current location</div></div>` : ""}
      <div class="actions"><button class="cancel">Cancel</button><button class="next" ${mode === "far" ? "disabled" : ""}>Next: photos</button></div>
    </div>
  </div></body></html>`;
}

describe("add plant pin step screenshots", () => {
  let browser: Browser;
  let origin = "";
  let server: ReturnType<typeof createServer>;
  const shots = [
    ["1.0", "off", "add-plant-pin-1x-yard-off.png"],
    ["1.0", "on", "add-plant-pin-1x-yard-on.png"],
    ["1.0", "unchecked", "add-plant-pin-1x-owner-unchecked.png"],
    ["1.0", "far", "add-plant-pin-1x-too-far.png"],
    ["2.0", "off", "add-plant-pin-2x-yard-off.png"],
    ["2.0", "on", "add-plant-pin-2x-yard-on.png"],
    ["2.0", "unchecked", "add-plant-pin-2x-owner-unchecked.png"],
    ["2.0", "far", "add-plant-pin-2x-too-far.png"],
  ] as const;

  beforeAll(async () => {
    const pages = new Map<string, string>();
    server = createServer((req, res) => {
      const name = (req.url ?? "").replace(/^\//, "");
      const shot = shots.find((entry) => entry[2] === name);
      const html = shot ? page(Number(shot[0]), shot[1]) : "missing";
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
      pages.set(name, html);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no server");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--no-sandbox"] });
    mkdirSync(artifacts, { recursive: true });
  });

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("captures the pin step at 1x and 2x", async () => {
    for (const [scale, , file] of shots) {
      const page = await browser.newPage({ viewport: { width: 390, height: 900 }, deviceScaleFactor: 1 });
      await page.goto(`${origin}/${file}`);
      const path = join(artifacts, file);
      await page.screenshot({ path, fullPage: true });
      await page.close();
    }
    expect(shots).toHaveLength(8);
  }, 60_000);
});
