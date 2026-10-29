import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";

import { resolvePlantSpotsScreenshotDir } from "@/components/plantSpotsScreenshotDir";

import {
  CLUBHOUSE_NOTE,
  foundInLine,
  seeAllBanner,
  SHOW_ALL_PLANTS_LABEL,
  USE_MY_LOCATION_LABEL,
} from "@/data/plantSpots";
import { theme } from "@/theme/theme";

type PageShot = {
  file: string;
  scale: 1 | 2;
  kind: "one" | "pin" | "nearest" | "map";
};

const shots: PageShot[] = [
  { file: "plant-one-spot-1x.png", scale: 1, kind: "one" },
  { file: "plant-one-spot-2x.png", scale: 2, kind: "one" },
  { file: "plant-spots-from-pin-1x.png", scale: 1, kind: "pin" },
  { file: "plant-spots-from-pin-2x.png", scale: 2, kind: "pin" },
  { file: "plant-spots-nearest-1x.png", scale: 1, kind: "nearest" },
  { file: "plant-spots-nearest-2x.png", scale: 2, kind: "nearest" },
  { file: "plant-spots-map-1x.png", scale: 1, kind: "map" },
  { file: "plant-spots-map-2x.png", scale: 2, kind: "map" },
];

function button(label: string): string {
  return `<button class="action" type="button">${label}</button>`;
}

function plantHtml(kind: PageShot["kind"], scale: number): string {
  const found = foundInLine(kind === "one" ? 1 : 3);
  const actions =
    kind === "one"
      ? button("See where")
      : kind === "pin"
        ? `${button("Back to this spot")}${button("See all 3 spots")}`
        : `<p class="note">${CLUBHOUSE_NOTE}</p>${button("Nearest spot")}${button("See all 3 spots")}<a class="loc">${USE_MY_LOCATION_LABEL}</a>`;
  const sticky = scale < 2 || kind !== "nearest";
  const block = `<div class="actions${sticky ? " sticky" : ""}">${actions}</div>`;
  return `<!doctype html><meta charset="utf-8"><style>
    html, body { margin: 0; background: ${theme.colors.sand}; color: ${theme.colors.ink}; font-family: system-ui, sans-serif; }
    body { width: 390px; min-height: 844px; position: relative; }
    header { padding: 16px; font-size: ${20 * scale}px; font-weight: 600; }
    main { padding: 72px 16px 180px; display: flex; flex-direction: column; gap: 12px; }
    h1 { margin: 0; font-size: ${30 * scale}px; line-height: ${36 * scale}px; }
    .found { margin: 0; font-size: ${18 * scale}px; line-height: ${28 * scale}px; }
    .actions { display: flex; flex-direction: column; gap: 8px; }
    .actions.sticky { position: absolute; left: 0; right: 0; bottom: 0; padding: 8px 16px 16px; background: ${theme.colors.sand}; border-top: 1px solid ${theme.colors.line}; }
    .action { min-height: ${theme.size.button}px; border: 2px solid ${theme.colors.saguaro}; border-radius: 12px; background: ${theme.colors.surface}; color: ${theme.colors.saguaro}; font: 600 ${20 * scale}px/${30 * scale}px system-ui, sans-serif; hyphens: none; overflow-wrap: normal; word-break: normal; }
    .note { margin: 0; font-size: ${16 * scale}px; }
    .loc { min-height: ${theme.size.minTap}px; display: flex; align-items: center; justify-content: center; color: ${theme.colors.saguaro}; font: 600 ${20 * scale}px/${30 * scale}px system-ui, sans-serif; hyphens: none; }
  </style>
  <header>‹ Back</header>
  <main>
    <h1>${kind === "one" ? "Lantana" : "Ocotillo"}</h1>
    <p class="found">${found}</p>
    ${sticky ? "" : block}
    <p>A shrub along the paths at Quail Creek.</p>
  </main>
  ${sticky ? block : ""}`;
}

function mapHtml(): string {
  const banner = seeAllBanner(3, "Ocotillo");
  return `<!doctype html><meta charset="utf-8"><style>
    html, body { margin: 0; background: #E7D3B0; color: ${theme.colors.ink}; font-family: system-ui, sans-serif; }
    body { width: 390px; height: 844px; position: relative; overflow: hidden; }
    .banner { position: absolute; top: 0; left: 0; right: 0; z-index: 3; display: flex; flex-direction: column; gap: 8px; padding: 16px; background: ${theme.colors.sand}; border-bottom: 1px solid ${theme.colors.line}; }
    h1 { margin: 0; font-size: 21px; line-height: 28px; }
    .show { min-height: ${theme.size.button}px; border: 0; border-radius: 12px; background: ${theme.colors.saguaro}; color: ${theme.colors.onColor}; font: 600 20px/30px system-ui, sans-serif; hyphens: none; }
    .map { position: absolute; inset: 0; }
    .pin { position: absolute; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 24px; border: 3px solid #fff; display: flex; align-items: center; justify-content: center; color: #fff; font: 700 20px/1 system-ui, sans-serif; }
    .credit { position: absolute; left: 8px; bottom: 8px; z-index: 4; margin: 0; background: #FFF9F0; color: #1C140E; font: 700 16px/1.3 sans-serif; padding: 8px 10px; border-radius: 8px; }
  </style>
  <div class="map" id="map">
    <div class="pin" data-pin="other" style="left: 70px; top: 620px; background: ${theme.colors.saguaro}; opacity: 0.35;"> </div>
    <div class="pin" data-pin="spot" style="left: 120px; background: ${theme.colors.terracotta};">1</div>
    <div class="pin" data-pin="spot" style="left: 250px; background: ${theme.colors.terracotta};">2</div>
    <div class="pin" data-pin="spot" style="left: 300px; background: ${theme.colors.terracotta};">3</div>
  </div>
  <div class="banner" data-banner>
    <h1>${banner}</h1>
    <button class="show" type="button">${SHOW_ALL_PLANTS_LABEL}</button>
  </div>
  <p class="credit">© OpenStreetMap contributors, via OpenFreeMap</p>`;
}

describe("plant spot screenshot directory", () => {
  it("uses PLANT_SPOTS_SCREENSHOT_DIR, otherwise a temp dir, and skips when that dir cannot be created", () => {
    const made: string[] = [];
    expect(
      resolvePlantSpotsScreenshotDir({ PLANT_SPOTS_SCREENSHOT_DIR: "/custom/shots" }, { mkdir: (dir) => made.push(dir) }),
    ).toBe("/custom/shots");
    expect(made).toEqual(["/custom/shots"]);
    expect(
      resolvePlantSpotsScreenshotDir({}, { fallbackDir: "/tmp/plant-spots", mkdir: () => undefined }),
    ).toBe("/tmp/plant-spots");
    expect(
      resolvePlantSpotsScreenshotDir(
        { PLANT_SPOTS_SCREENSHOT_DIR: "/blocked" },
        {
          mkdir: () => {
            throw new Error("EACCES");
          },
        },
      ),
    ).toBeNull();
  });
});

describe("multi-location screenshots", () => {
  it("saves the plant page and the see-all map at 1x and 2x", async (ctx) => {
    const artifacts = resolvePlantSpotsScreenshotDir();
    if (!artifacts) {
      ctx.skip();
      return;
    }
    const browser = await chromium.launch({
      headless: true,
      executablePath: "/usr/bin/google-chrome",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    try {
      for (const shot of shots) {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: shot.scale,
        });
        const page = await context.newPage();
        await page.setContent(shot.kind === "map" ? mapHtml() : plantHtml(shot.kind, shot.scale), { waitUntil: "load" });
        if (shot.kind === "map") {
          const fit = await page.evaluate(() => {
            const banner = document.querySelector("[data-banner]");
            const map = document.getElementById("map");
            if (!(banner instanceof HTMLElement) || !map) return { banner: 0, hidden: true, credit: false };
            const height = Math.round(banner.getBoundingClientRect().height);
            map.style.paddingTop = `${height}px`;
            const spots = [...document.querySelectorAll<HTMLElement>('[data-pin="spot"]')];
            spots.forEach((pin, index) => {
              pin.style.top = `${height + 80 + index * 70}px`;
            });
            const hidden = spots.some((pin) => pin.getBoundingClientRect().top < height - 1);
            const credit = document.querySelector(".credit");
            const creditBox = credit?.getBoundingClientRect();
            return {
              banner: height,
              hidden,
              credit: Boolean(creditBox && creditBox.bottom <= window.innerHeight && creditBox.top >= height),
            };
          });
          expect(fit.banner).toBeGreaterThan(theme.size.button);
          expect(fit.hidden).toBe(false);
          expect(fit.credit).toBe(true);
        } else {
          const broken = await page.evaluate(() => {
            const failures: string[] = [];
            for (const node of document.querySelectorAll<HTMLElement>(".action, .loc")) {
              const style = getComputedStyle(node);
              const inner = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
              for (const word of (node.textContent ?? "").split(/\s+/)) {
                if (!word) continue;
                const probe = document.createElement("span");
                probe.style.font = style.font;
                probe.style.whiteSpace = "nowrap";
                probe.textContent = word;
                document.body.appendChild(probe);
                const width = probe.getBoundingClientRect().width;
                probe.remove();
                if (width > inner + 1) failures.push(word);
              }
            }
            return failures;
          });
          expect(broken).toEqual([]);
        }
        await page.screenshot({ path: `${artifacts}/${shot.file}`, fullPage: shot.kind !== "map" });
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }, 30000);
});
