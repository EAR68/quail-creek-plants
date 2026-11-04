import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const out = "docs/screenshots/plant-page";
mkdirSync(out, { recursive: true });

function page(scale) {
  const name = Math.round(22 * scale);
  const sci = Math.round(16 * scale);
  const body = Math.round(18 * scale);
  return `<!doctype html><meta charset="utf-8"><style>
    html, body { margin: 0; background: #F7EFE2; font-family: system-ui, sans-serif; color: #1F1A17; }
    .header { position: sticky; top: 0; background: #F7EFE2; padding: 12px 16px 16px; box-shadow: 0 2px 8px rgba(31,26,23,0.12); }
    .back { min-height: 56px; min-width: 56px; display: inline-flex; align-items: center; padding: 0 12px; border: 0; border-radius: 12px; background: #fff; font-weight: 600; font-size: ${Math.round(20 * scale)}px; }
    h1 { margin: 8px 0 0; font-size: ${name}px; line-height: 1.2; font-weight: 700; hyphens: none; }
    .sci { margin: 0; font-size: ${sci}px; font-style: italic; color: #4A4038; hyphens: none; }
    .hero { height: ${Math.round(220 * Math.min(scale, 1.4))}px; background: #2F5D3A; color: #fff; display: flex; align-items: end; padding: 12px; font-size: ${body}px; }
    .rule { height: 1px; background: #8A7B6A; margin: 16px 0; }
    h2 { margin: 0 0 4px; font-size: ${Math.round(20 * scale)}px; }
    .count { margin: 0 0 12px; font-size: ${body}px; }
    .spot { display: flex; align-items: center; gap: 8px; min-height: 48px; margin-top: 12px; }
    .pin { width: 36px; height: 36px; border-radius: 18px; background: #A3402A; color: #fff; border: 3px solid #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; }
    .spot h3 { margin: 0; font-size: ${Math.round(20 * scale)}px; }
    .tiles { display: flex; gap: 8px; margin-top: 8px; }
    .thumb, .more { width: 96px; height: 96px; border-radius: 12px; }
    .thumb { background: #EADBC2; }
    .more { min-height: 48px; background: #EADBC2; display: flex; align-items: center; justify-content: center; font-weight: 600; color: #2F5D3A; font-size: ${Math.round(16 * scale)}px; text-align: center; }
    h2.about { margin-top: 24px; }
    p { font-size: ${body}px; line-height: 1.4; hyphens: none; }
  </style>
  <div class="header">
    <button class="back" type="button">‹ Back</button>
    <h1>Ocotillo</h1>
    <p class="sci">Fouquieria splendens</p>
  </div>
  <div class="hero" role="img" aria-label="Ocotillo in bloom"></div>
  <div style="padding: 0 16px 32px">
    <div class="rule"></div>
    <h2>Photos by spot</h2>
    <p class="count" aria-label="3 spots, 8 photos">3&nbsp;spots · 8&nbsp;photos</p>
    <div class="spot"><div class="pin">1</div><h3>Spot 1 · Via Del Oro</h3></div>
    <div class="tiles"><div class="thumb"></div><div class="thumb"></div><div class="more">+ 2 more</div></div>
    <div class="spot"><div class="pin">2</div><h3>Spot 2 · Clubhouse patio</h3></div>
    <div class="tiles"><div class="thumb"></div><div class="thumb"></div></div>
    <h2 class="about">About</h2>
    <p>A tall desert plant with red flowers at the stem tips.</p>
  </div>`;
}

const browser = await chromium.launch({ headless: true });
for (const scale of [1, 2]) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const tab = await context.newPage();
  await tab.setContent(page(scale));
  await tab.screenshot({ path: `${out}/plant-page-${scale === 1 ? "1x" : "2x"}.png`, fullPage: true });
  await context.close();
}
await browser.close();
console.log(`wrote ${out}/plant-page-1x.png and ${out}/plant-page-2x.png`);
