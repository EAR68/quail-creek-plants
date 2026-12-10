import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** Real Field check pin step, rendered with react-native-web. Not an HTML mock. */
const OUT = "/tmp/fieldcheck-add-pin";
const artifacts = "/opt/cursor/artifacts";

async function launchBrowser(): Promise<Browser | null> {
  const candidates = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(
    (item): item is string => typeof item === "string" && existsSync(item),
  );
  for (const executablePath of candidates) {
    try {
      return await chromium.launch({ executablePath, headless: true, args: ["--no-sandbox"] });
    } catch {
      // Next browser.
    }
  }
  try {
    return await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  } catch {
    return null;
  }
}

const shots = [
  { fs: 1, yard: 0, owner: 0, far: 0, file: "add-plant-pin-real-1x-yard-off.png" },
  { fs: 1, yard: 1, owner: 1, far: 0, file: "add-plant-pin-real-1x-yard-on.png" },
  { fs: 1, yard: 1, owner: 0, far: 0, file: "add-plant-pin-real-1x-owner-unchecked.png" },
  { fs: 1, yard: 0, owner: 0, far: 1, file: "add-plant-pin-real-1x-too-far.png" },
  { fs: 2, yard: 0, owner: 0, far: 0, file: "add-plant-pin-real-2x-yard-off.png" },
  { fs: 2, yard: 1, owner: 1, far: 0, file: "add-plant-pin-real-2x-yard-on.png" },
  { fs: 2, yard: 1, owner: 0, far: 0, file: "add-plant-pin-real-2x-owner-unchecked.png" },
  { fs: 2, yard: 0, owner: 0, far: 1, file: "add-plant-pin-real-2x-too-far.png" },
] as const;

describe("real add-pin step", () => {
  let browser: Browser | null = null;
  let server: ReturnType<typeof createServer>;
  let origin = "";

  beforeAll(async () => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("VITEST") && key !== "NODE_ENV" && key !== "TEST"));
    execFileSync("npx", ["vite", "build", "--config", "scripts/fieldcheck-web/vite.config.mts"], {
      stdio: "ignore",
      timeout: 240_000,
      env: { ...env, NODE_ENV: "production", FIELDCHECK_OUT: OUT },
    });
    server = createServer((req, res) => {
      let file = path.join(OUT, decodeURIComponent(String(req.url ?? "/").split("?")[0]));
      if (file.endsWith("/")) file += "index.html";
      if (!existsSync(file)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".css") ? "text/css" : "text/html";
      res.writeHead(200, { "content-type": type });
      res.end(readFileSync(file));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no test server");
    origin = `http://127.0.0.1:${address.port}`;
    browser = await launchBrowser();
    mkdirSync(artifacts, { recursive: true });
  }, 300_000);

  afterAll(async () => {
    await browser?.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }, 30_000);

  async function open(page: Page, shot: (typeof shots)[number]) {
    await page.goto(`${origin}/?flow=add&fs=${shot.fs}&yard=${shot.yard}&owner=${shot.owner}&far=${shot.far}`);
    await page.waitForSelector("[data-testid=add-plant-pin-extras]", { timeout: 15_000 });
    await page.waitForSelector("text=Next: photos", { timeout: 15_000 });
  }

  it("renders the real pin step at 1x and 2x", async (ctx) => {
    if (!browser) return ctx.skip();
    for (const shot of shots) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
      await open(page, shot);
      const scroll = page.locator("[data-testid=move-scroll]");
      await scroll.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      const extras = page.locator("[data-testid=add-plant-pin-extras]");
      const label = extras.getByText("Private yard, visible from the sidewalk");
      expect(await label.textContent()).toBe("Private yard, visible from the sidewalk");
      const next = page.getByRole("button", { name: "Next: photos" });
      const nextBox = await next.boundingBox();
      const labelBox = await label.boundingBox();
      expect(nextBox).not.toBeNull();
      expect(labelBox).not.toBeNull();
      expect((nextBox?.y ?? 0) + (nextBox?.height ?? 0)).toBeLessThanOrEqual(844);
      expect(labelBox?.y ?? 0).toBeLessThan(nextBox?.y ?? 0);
      if (shot.fs >= 1.5) expect(labelBox?.height ?? 0).toBeGreaterThan(60);
      await page.screenshot({ path: path.join(artifacts, shot.file), fullPage: true });
      const wanted = shot.yard ? "On" : "Off";
      const extrasText = await extras.innerText();
      const search = await page.evaluate(() => location.search);
      const state = extras.getByText(wanted, { exact: true });
      const stateCount = await state.count();
      expect(stateCount, `${search}\n${extrasText}`).toBeGreaterThan(0);
      const stateBox = await state.boundingBox();
      expect(Math.abs((stateBox?.y ?? 0) - (labelBox?.y ?? 0)), `${shot.file} label ${labelBox?.y} state ${stateBox?.y}`).toBeLessThan(24);
      expect(await page.getByText("Too far from Quail Creek").count()).toBe(shot.far ? 1 : 0);
      expect(await next.isDisabled()).toBe(shot.far === 1);
      if (shot.yard && !shot.owner) {
        expect(await page.getByText("Without the owner's OK, this spot saves as pending and stays hidden until it's approved.").count()).toBe(1);
      }
      await page.close();
    }
  }, 120_000);
});
