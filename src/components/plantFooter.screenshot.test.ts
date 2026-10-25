import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "playwright-core";
import { describe, expect, it } from "vitest";

import { plantFooterIsSticky, plantFooterMetrics } from "@/data/plantFooter";
import { plantButtonLabel, plantCounterLabel } from "@/data/plantSwipe";
import { theme } from "@/theme/theme";

const artifacts = process.env.PLANT_FOOTER_SCREENSHOT_DIR || join(tmpdir(), "quail-creek-plant-footer");

type Shot = {
  name: string;
  width: number;
  height: number;
  fontScale: number;
  file: string;
};

const shots: Shot[] = [
  { name: "320dp at 1x", width: 320, height: 800, fontScale: 1, file: "plant-footer-320-1x.png" },
  { name: "320dp at 1.5x", width: 320, height: 800, fontScale: 1.5, file: "plant-footer-320-1.5x.png" },
  { name: "320dp at 2x", width: 320, height: 800, fontScale: 2, file: "plant-footer-320-2x.png" },
  { name: "390dp at 1x", width: 390, height: 844, fontScale: 1, file: "plant-footer-390-1x.png" },
  { name: "390dp at 2x", width: 390, height: 844, fontScale: 2, file: "plant-footer-390-2x.png" },
  { name: "non-sticky at 2x", width: 390, height: 560, fontScale: 2, file: "plant-footer-nonsticky-2x.png" },
];

function footerHtml(shot: Shot): string {
  const index = 4;
  const count = 7;
  const metrics = plantFooterMetrics(shot.width, shot.fontScale, index, count, 0);
  const sticky = plantFooterIsSticky(metrics.height, shot.height);
  const previous = plantButtonLabel("previous");
  const next = plantButtonLabel("next");
  const counter = plantCounterLabel(index, count);
  const button = (label: string) =>
    `<div class="button${metrics.tier === "stack" ? " full" : ""}" data-button><div class="label">${label}</div></div>`;
  const place = `<div class="counter">${counter}</div>`;
  let footer = "";
  if (metrics.tier === "stack") footer = `<div class="stack">${place}${button(previous)}${button(next)}</div>`;
  else if (metrics.tier === "split") footer = `<div class="stack">${place}<div class="row">${button(previous)}${button(next)}</div></div>`;
  else footer = `<div class="row">${button(previous)}${place}${button(next)}</div>`;
  const footerClass = sticky ? "footer sticky" : "footer flow";
  return `<!doctype html><meta charset="utf-8"><style>
    :root { --fs: ${shot.fontScale}; }
    html, body { margin: 0; background: ${theme.colors.sand}; }
    body { font-family: system-ui, sans-serif; color: ${theme.colors.ink}; }
    .screen { width: ${shot.width}px; ${sticky ? `min-height: ${shot.height}px;` : ""} position: relative; background: ${theme.colors.sand}; }
    .header { position: absolute; top: 0; left: 0; right: 0; z-index: 2; padding: 16px; background: ${theme.colors.sand}; border-bottom: 1px solid ${theme.colors.line}; }
    .back { font-size: calc(20px * var(--fs)); font-weight: 600; line-height: calc(30px * var(--fs)); }
    .content { padding: ${72 + 20 * shot.fontScale}px 16px 24px; display: flex; flex-direction: column; gap: 16px; }
    h1 { margin: 0; font-size: calc(30px * var(--fs)); line-height: calc(36px * var(--fs)); }
    p { margin: 0; font-size: calc(18px * var(--fs)); line-height: calc(28px * var(--fs)); }
    .section { font-size: calc(20px * var(--fs)); font-weight: 600; }
    .footer { background: ${theme.colors.sand}; }
    .footer.sticky { position: absolute; left: 0; right: 0; bottom: 0; border-top: 1px solid ${theme.colors.line}; padding: 8px 16px 12px; }
    .footer.flow { border-top: 1px solid ${theme.colors.line}; padding: 8px 0 12px; }
    .row { display: flex; gap: 8px; align-items: stretch; }
    .stack { display: flex; flex-direction: column; gap: 8px; }
    .button { flex: 1; min-height: 56px; box-sizing: border-box; display: flex; align-items: center; justify-content: center; padding: 8px 12px; border: 2px solid ${theme.colors.saguaro}; border-radius: 12px; background: ${theme.colors.surface}; }
    .button.full { width: 100%; flex: none; }
    .label { font-size: calc(20px * var(--fs)); line-height: calc(30px * var(--fs)); font-weight: 600; text-align: center; hyphens: none; overflow-wrap: normal; word-break: normal; }
    .counter { font-size: calc(21px * var(--fs)); line-height: calc(28px * var(--fs)); font-weight: 600; text-align: center; }
  </style>
  <div class="screen">
    <div class="header"><div class="back">‹ Back</div></div>
    <div class="content">
      <h1>Ocotillo</h1>
      <p>The stems stay green all year. Previous and Next stay with this plant.</p>
      <div class="section">Where these facts come from</div>
      ${sticky ? "" : `<div class="${footerClass}">${footer}</div>`}
    </div>
    ${sticky ? `<div class="${footerClass}">${footer}</div>` : ""}
  </div>`;
}

describe("plant footer screenshots", () => {
  it("renders the measured tiers without breaking a word", async () => {
    mkdirSync(artifacts, { recursive: true });
    const browser = await chromium.launch({
      headless: true,
      executablePath: "/usr/bin/google-chrome",
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    try {
      const page = await browser.newPage();
      const saved: string[] = [];
      for (const shot of shots) {
        const metrics = plantFooterMetrics(shot.width, shot.fontScale, 4, 7, 0);
        const sticky = plantFooterIsSticky(metrics.height, shot.height);
        if (shot.file.includes("nonsticky")) expect(sticky).toBe(false);
        if (shot.width === 320 && shot.fontScale === 1) expect(metrics.tier).toBe("split");
        if (shot.width === 320 && shot.fontScale >= 1.5) expect(metrics.tier).toBe("stack");
        await page.setViewportSize({ width: shot.width, height: shot.height });
        await page.setContent(footerHtml(shot), { waitUntil: "load" });
        const fit = await page.evaluate(() => {
          const broken: string[] = [];
          for (const button of document.querySelectorAll<HTMLElement>("[data-button]")) {
            const label = button.querySelector(".label");
            if (!label) continue;
            const style = getComputedStyle(button);
            const pad =
              parseFloat(style.paddingLeft) +
              parseFloat(style.paddingRight) +
              parseFloat(style.borderLeftWidth) +
              parseFloat(style.borderRightWidth);
            const inner = button.clientWidth - pad;
            const font = getComputedStyle(label).font;
            for (const word of (label.textContent ?? "").split(" ")) {
              const probe = document.createElement("span");
              probe.style.font = font;
              probe.style.whiteSpace = "nowrap";
              probe.textContent = word;
              document.body.appendChild(probe);
              const width = probe.getBoundingClientRect().width;
              probe.remove();
              if (width > inner + 0.5) broken.push(`${word} ${width} > ${inner}`);
            }
          }
          const counter = document.querySelector(".counter")?.textContent ?? "";
          const back = document.querySelector(".back")?.textContent ?? "";
          const flow = document.querySelector(".footer.flow") !== null;
          return { broken, counter, back, flow };
        });
        expect(fit.broken).toEqual([]);
        expect(fit.counter).toBe("Plant 5 of 7");
        expect(fit.back.startsWith("‹")).toBe(true);
        expect(fit.flow).toBe(!sticky);
        const path = join(artifacts, shot.file);
        await page.locator(".screen").screenshot({ path });
        saved.push(shot.file);
      }
      expect(saved).toEqual(shots.map((shot) => shot.file));
    } finally {
      await browser.close();
    }
  });
});
