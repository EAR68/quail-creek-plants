import { readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getConfig } from "@expo/config";
import { compileModsAsync } from "@expo/config-plugins/build/plugins/mod-compiler.js";
import { describe, expect, it } from "vitest";

const HOME_LABEL = "Wendalong";
const SHORT_MARK = "Wen" + "d";

const require = createRequire(join(process.cwd(), "package.json"));
const { withName } = require(join(process.cwd(), "node_modules/@expo/config-plugins/build/android/Name.js")) as {
  withName: (config: { name: string; slug: string }) => { name: string; slug: string };
};
const withLauncherLabel = require(join(process.cwd(), "plugins/withLauncherLabel.js")) as (
  config: { name: string; slug: string },
) => { name: string; slug: string };

function filesUnder(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) found.push(...filesUnder(path));
    else found.push(path);
  }
  return found;
}

function stringsIn(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") found.push(value);
  else if (Array.isArray(value)) value.forEach((item) => stringsIn(item, found));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => stringsIn(item, found));
  return found;
}

describe("launcher name", () => {
  it("resolves the home-screen name to Wendalong and leaves the ids alone", async () => {
    const { exp } = getConfig(process.cwd(), { skipSDKVersionRequirement: true });
    expect(exp.name).toBe("Quail Creek Wonder");
    expect(exp.slug).toBe("quail-creek-plants");
    expect(exp.owner).toBe("ear168");
    expect(exp.scheme).toBe("quailcreekplants");
    expect(exp.version).toBe("1.0.1");
    expect(exp.extra?.eas?.projectId).toBe("f2dc480b-0b75-4f05-9f5b-11c7431af404");
    expect(exp.ios?.bundleIdentifier).toBe("com.ear68.quailcreekwonder");
    expect(exp.ios?.buildNumber).toBe("21");
    expect(exp.android?.package).toBe("com.ear68.quailcreekwonder");
    expect(exp.android?.versionCode).toBe(51);
    expect(exp.ios?.infoPlist?.CFBundleDisplayName).toBe(HOME_LABEL);
    expect(exp.ios?.infoPlist?.CFBundleDisplayName).not.toBe(SHORT_MARK);
    expect(exp.ios?.infoPlist?.NSLocationWhenInUseUsageDescription).toContain("Quail Creek Wonder");

    const root = await mkdtemp(join(tmpdir(), "launcher-name-"));
    try {
      const values = join(root, "android/app/src/main/res/values");
      await mkdir(values, { recursive: true });
      await writeFile(
        join(values, "strings.xml"),
        '<resources><string name="app_name">Quail Creek Wonder</string></resources>',
      );
      let config = withLauncherLabel({ name: exp.name ?? "", slug: exp.slug ?? "" });
      config = withName(config);
      await compileModsAsync(config, { projectRoot: root, platforms: ["android"] });
      const xml = await readFile(join(values, "strings.xml"), "utf8");
      expect(xml).toContain(`<string name="app_name">${HOME_LABEL}</string>`);
      expect(xml).not.toContain("Quail Creek Wonder");
      expect(xml).not.toContain(`>${SHORT_MARK}<`);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("never uses the short mark as a label, name, or string", () => {
    const config = JSON.parse(readFileSync("app.json", "utf8")) as unknown;
    const plugin = readFileSync("plugins/withLauncherLabel.js", "utf8");
    const about = readFileSync("src/app/about.tsx", "utf8");
    const standalone = new RegExp(`(^|[^A-Za-z])${SHORT_MARK}([^A-Za-z]|$)`);
    expect(stringsIn(config).filter((value) => value === SHORT_MARK)).toEqual([]);
    expect(stringsIn(config)).toContain(HOME_LABEL);
    expect(plugin).toContain(`const LAUNCHER_LABEL = "${HOME_LABEL}"`);
    expect(plugin).not.toMatch(standalone);
    expect(about).toContain("Quail Creek Wonder");
    expect(about).not.toContain(HOME_LABEL);
    const scanned = ["app.json", "plugins/withLauncherLabel.js", ...filesUnder("src").filter((path) => !path.endsWith("launcherName.test.ts"))];
    const hits = scanned.filter((path) => standalone.test(readFileSync(path, "utf8")));
    expect(hits).toEqual([]);
  });
});
