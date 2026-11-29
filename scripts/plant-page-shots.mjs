import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright-core";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "docs/screenshots/plant-page");
mkdirSync(out, { recursive: true });

const photo = (file) => {
  const bytes = readFileSync(resolve(root, "assets/plants", file));
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
};

function page(scale, scrolled) {
  const pin = Math.max(32, Math.round(32 * scale));
  const rem = (px) => `${px / 16}rem`;
  const shadow = scrolled ? "box-shadow: 0 2px 8px rgba(31,26,23,0.18);" : "";
  const name = 22 * (scrolled ? 0.92 : 1);
  return `<!doctype html><meta charset="utf-8"><style>
    html { font-size: ${16 * scale}px; }
    body { margin: 0; width: 390px; background: #F7EFE2; font-family: system-ui, sans-serif; color: #1F1A17; font-size: 1.125rem; }
    .header { position: sticky; top: 0; z-index: 2; background: #F7EFE2; padding: 12px 16px 12px; ${shadow} }
    .back { min-height: 56px; display: inline-flex; align-items: center; padding: 0 12px; border: 0; border-radius: 12px; background: #EADBC2; font-weight: 600; font-size: ${rem(20)}; }
    h1 { margin: 8px 0 0; font-size: ${rem(name)}; line-height: 1.25; font-weight: 700; hyphens: none; overflow-wrap: normal; word-break: normal; }
    .sci { margin: 2px 0 0; font-size: ${rem(16 * (scrolled ? 0.92 : 1))}; font-style: italic; color: #4A4038; hyphens: none; }
    .hero { width: 390px; height: 220px; object-fit: cover; display: block; background: #2F5D3A; }
    .body { padding: 0 16px 32px; }
    .rule { height: 1px; background: #8A7B6A; margin: 16px 0; }
    h2 { margin: 0 0 4px; font-size: ${rem(20)}; hyphens: none; }
    .count { margin: 0 0 8px; font-size: ${rem(18)}; }
    .spot { display: flex; align-items: flex-start; gap: 8px; margin-top: 16px; }
    .spot.other { margin-top: 16px; }
    .spot.other h3 { margin: 0; font-size: ${rem(20)}; line-height: 1.25; hyphens: none; }
    .pin { width: ${pin}px; height: ${pin}px; border-radius: ${pin / 2}px; background: #A3402A; color: #fff; border: 3px solid #fff; box-sizing: border-box; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: ${rem(Math.max(14, Math.round(32 * 0.4)))}; flex: 0 0 ${pin}px; }
    .spot h3 { margin: 0; font-size: ${rem(20)}; line-height: 1.25; hyphens: none; }
    .tiles { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
    .thumb { width: 96px; height: 96px; object-fit: cover; border-radius: 12px; background: #EADBC2; }
    .more { min-width: ${rem(96)}; min-height: ${rem(96)}; border-radius: 12px; background: #EADBC2; display: flex; align-items: center; justify-content: center; font-weight: 600; color: #2F5D3A; font-size: ${rem(16)}; text-align: center; padding: 8px; }
    h2.about { margin-top: 24px; }
    p.about { font-size: ${rem(18)}; line-height: 1.4; hyphens: none; }
  </style>
  <div class="header">
    <button class="back" type="button">‹ Back</button>
    <h1>Ocotillo</h1>
    <p class="sci">Fouquieria splendens</p>
  </div>
  <img class="hero" alt="" src="${photo("ocotillo_1_habit.jpg")}" />
  <div class="body">
    <div class="rule"></div>
    <h2>Photos by spot</h2>
    <p class="count">4&nbsp;spots · 11&nbsp;photos</p>
    <div class="spot"><div class="pin">1</div><h3>Spot 1 · East Quail Crossing Boulevard</h3></div>
    <div class="tiles">
      <img class="thumb" alt="" src="${photo("ocotillo_2_leaves.jpg")}" />
      <img class="thumb" alt="" src="${photo("ocotillo_3_base.jpg")}" />
    </div>
    <div class="spot"><div class="pin">2</div><h3>Spot 2 · East Longspur Plaza</h3></div>
    <div class="tiles">
      <img class="thumb" alt="" src="${photo("ocotillo_7_second-planting.jpg")}" />
      <img class="thumb" alt="" src="${photo("ocotillo_8_second-planting.jpg")}" />
    </div>
    <div class="spot"><div class="pin">3</div><h3>Spot 3 · East Quail Crossing Boulevard</h3></div>
    <div class="tiles"><img class="thumb" alt="" src="${photo("ocotillo_9_leafy.jpg")}" /></div>
    <div class="spot"><div class="pin">4</div><h3>Spot 4 · East Quail Crossing Boulevard</h3></div>
    <div class="tiles"><img class="thumb" alt="" src="${photo("ocotillo_11_roadside.jpg")}" /></div>
    <div class="spot other"><h3>Other photos</h3></div>
    <div class="tiles">
      <img class="thumb" alt="" src="${photo("ocotillo_4_yellow-leaves.jpg")}" />
      <img class="thumb" alt="" src="${photo("ocotillo_5_flowers.jpg")}" />
      <div class="more">+ 2 more</div>
    </div>
    <h2 class="about">About</h2>
    <p class="about">A desert landmark: a fountain of tall, spiny, whip-like stems that leaf out after rain and carry red flowers at the tips.</p>
  </div>`;
}

const browser = await chromium.launch({ headless: true });
const measured = {};
for (const scale of [1, 2]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const tab = await context.newPage();
  await tab.setContent(page(scale, false), { waitUntil: "load" });
  await tab.waitForTimeout(300);
  const width = await tab.evaluate(() => document.documentElement.clientWidth);
  if (width !== 390) throw new Error(`viewport is ${width}, expected 390`);
  measured[scale] = await tab.evaluate(() => ({
    root: parseFloat(getComputedStyle(document.documentElement).fontSize),
    name: parseFloat(getComputedStyle(document.querySelector("h1")).fontSize),
    count: parseFloat(getComputedStyle(document.querySelector(".count")).fontSize),
    spot: parseFloat(getComputedStyle(document.querySelector("h3")).fontSize),
  }));
  if (scale === 2) {
    await tab.screenshot({ path: `${out}/plant-page-2x.png`, fullPage: true });
  }
  await context.close();
}
if (measured[1].root !== 16 || measured[2].root !== 32) {
  throw new Error(`root font scale is ${measured[1].root} and ${measured[2].root}, expected 16 and 32`);
}
for (const key of ["name", "count", "spot"]) {
  const ratio = measured[2][key] / measured[1][key];
  if (Math.abs(ratio - 2) > 0.01) throw new Error(`${key} scale is ${ratio}, expected 2`);
}
console.log("font scale", measured);
const scrolled = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const tab = await scrolled.newPage();
await tab.setContent(page(1, true), { waitUntil: "load" });
await tab.evaluate(() => window.scrollTo(0, 280));
await tab.waitForTimeout(200);
await tab.screenshot({ path: `${out}/plant-page-scrolled-1x.png`, fullPage: false });
await scrolled.close();
await browser.close();
console.log("wrote plant-page-2x.png at a 32px root font size, twice the 16px scale");
