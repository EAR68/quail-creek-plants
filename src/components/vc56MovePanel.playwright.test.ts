import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * vc56 UI Designer item 1, rendered: FieldCheckMode in react-native-web (scripts/fieldcheck-web),
 * at QA's emulator window (411x707dp), text scaled like Android (maxFontSizeMultiplier honoured).
 * Move mode needs an admin sign-in on the phone; this harness renders the same component without one.
 */
const OUT = "/tmp/fieldcheck-web-out";
const SHOTS = process.env.VC56_SHOTS_DIR;

async function launchBrowser(): Promise<Browser | null> {
  try {
    return await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  } catch {
    for (const executablePath of ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter((p) => existsSync(p))) {
      try {
        return await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
      } catch {
        // Next.
      }
    }
  }
  return null;
}

type Box = { top: number; bottom: number; height: number };

describe("vc56 item 1: Up/Down clear the fade on the first render (web render of the move panel)", () => {
  let browser: Browser | null = null;
  let server: ReturnType<typeof createServer>;
  let origin = "";

  beforeAll(async () => {
    // Build outside vitest's environment (NODE_ENV=test and the VITEST_* variables change vite's build).
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("VITEST") && key !== "NODE_ENV" && key !== "TEST"));
    execFileSync("npx", ["vite", "build", "--config", "scripts/fieldcheck-web/vite.config.mts"], { stdio: "ignore", timeout: 240_000, env: { ...env, NODE_ENV: "production" } });
    server = createServer((req, res) => {
      let file = path.join(OUT, decodeURIComponent(String(req.url ?? "/").split("?")[0]));
      if (file.endsWith("/")) file += "index.html";
      if (!existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "content-type": file.endsWith(".js") ? "text/javascript" : file.endsWith(".html") ? "text/html" : file.endsWith(".css") ? "text/css" : "application/octet-stream" });
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no test server");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await launchBrowser();
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 30_000);

  for (const fs of [1.3, 1.5, 2]) {
    for (const online of [true, false]) {
      for (const moved of [false, true]) {
        const name = `${fs}x-${online ? "online" : "offline"}-${moved ? "after-move" : "first-render"}`;
        it(`${name}: the first arrow row (48dp+) and its labels end at least 8dp above the fade, without scrolling`, async (ctx) => {
          if (!browser) return ctx.skip();
          const page = await browser.newPage({ viewport: { width: 411, height: 707 }, deviceScaleFactor: 2.625 });
          try {
            await page.goto(`${origin}/?fs=${fs}&online=${online ? 1 : 0}`);
            await page.waitForFunction(() => Boolean((window as unknown as { __fc?: { current: unknown } }).__fc?.current), undefined, { timeout: 15_000 });
            await page.evaluate(() => (window as unknown as { __fc: { current: { startMove: (id: string, n: number) => void } } }).__fc.current.startMove("tecoma-orange-jubilee", 1));
            await page.waitForSelector("[data-testid=arrow-row]", { timeout: 10_000 });
            if (moved) {
              await page.getByRole("button", { name: /^Move pin .*(north|up)/i }).first().click();
              await page.waitForTimeout(300);
            }
            await page.waitForTimeout(400);
            const m = await page.evaluate(() => {
              const box = (el: Element | null) => (el ? (({ top, bottom, height }) => ({ top, bottom, height }))(el.getBoundingClientRect()) : null);
              const rows = document.querySelector("[data-testid=arrow-row]")!;
              const first = rows.children.length > 1 && rows.children[0].querySelectorAll("[role=button]").length ? rows.children[0] : rows;
              const buttons = [...first.querySelectorAll("[role=button]")];
              const labels = buttons.map((b) => b.textContent);
              return {
                row: box(first),
                buttons: buttons.map(box),
                labels,
                fade: box(document.querySelector("[data-testid=move-fade]")),
                scroll: box(document.querySelector("[data-testid=move-scroll]")),
                scrollTop: document.querySelector("[data-testid=move-scroll]")!.scrollTop,
                footer: document.querySelector("[data-testid=move-footer]")!.textContent,
              };
            });
            if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `move-${name}.png`) });
            expect(m.scrollTop).toBe(0);
            expect(m.labels.slice(0, 2)).toEqual(fs >= 1.3 ? ["Up", "Down"] : expect.anything());
            const limit = (m.fade ?? m.scroll)!.top;
            for (const button of m.buttons as Box[]) {
              expect(button.height).toBeGreaterThanOrEqual(48);
              expect(limit - button.bottom).toBeGreaterThanOrEqual(8);
            }
            if (online) expect(m.footer).not.toContain("Offline");
            else expect(m.footer).toContain("\u00a0· Offline");
          } finally {
            await page.close();
          }
        }, 120_000);
      }
    }
  }
});
