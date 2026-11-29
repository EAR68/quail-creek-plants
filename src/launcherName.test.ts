import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getConfig } from "@expo/config";
import { compileModsAsync } from "@expo/config-plugins/build/plugins/mod-compiler.js";
import { describe, expect, it } from "vitest";

const require = createRequire(join(process.cwd(), "package.json"));
const { withName } = require(join(process.cwd(), "node_modules/@expo/config-plugins/build/android/Name.js")) as {
  withName: (config: { name: string; slug: string }) => { name: string; slug: string };
};
const withLauncherLabel = require(join(process.cwd(), "plugins/withLauncherLabel.js")) as (
  config: { name: string; slug: string },
) => { name: string; slug: string };

describe("launcher name", () => {
  it("resolves the home-screen name to Wonder and leaves the ids alone", async () => {
    const { exp } = getConfig(process.cwd(), { skipSDKVersionRequirement: true });
    expect(exp.name).toBe("Quail Creek Wonder");
    expect(exp.slug).toBe("quail-creek-plants");
    expect(exp.owner).toBe("ear168");
    expect(exp.scheme).toBe("quailcreekplants");
    expect(exp.version).toBe("1.0.1");
    expect(exp.extra?.eas?.projectId).toBe("f2dc480b-0b75-4f05-9f5b-11c7431af404");
    expect(exp.ios?.bundleIdentifier).toBe("com.ear68.quailcreekwonder");
    expect(exp.ios?.buildNumber).toBe("20");
    expect(exp.android?.package).toBe("com.ear68.quailcreekwonder");
    expect(exp.android?.versionCode).toBe(45);
    expect(exp.ios?.infoPlist?.CFBundleDisplayName).toBe("Wonder");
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
      expect(xml).toContain('<string name="app_name">Wonder</string>');
      expect(xml).not.toContain("Quail Creek Wonder");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
