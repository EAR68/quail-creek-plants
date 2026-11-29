const fs = require("fs");
const path = require("path");

const { withFinalizedMod } = require("@expo/config-plugins");

const LAUNCHER_LABEL = "Wendalong";

/**
 * Android home-screen label. expo.name stays "Quail Creek Wonder", which also
 * sets the Gradle project name and the iOS bundle name. This runs after that
 * name plugin and replaces only app_name. The label is the full word
 * Wendalong. Do not shorten it.
 */
function withLauncherLabel(config) {
  return withFinalizedMod(config, [
    "android",
    async (modConfig) => {
      const file = path.join(modConfig.modRequest.platformProjectRoot, "app/src/main/res/values/strings.xml");
      if (!fs.existsSync(file)) return modConfig;
      const xml = fs.readFileSync(file, "utf8");
      const next = xml.replace(/(<string\s+name="app_name"[^>]*>)[\s\S]*?(<\/string>)/, `$1${LAUNCHER_LABEL}$2`);
      if (next === xml) throw new Error("android strings.xml has no app_name");
      fs.writeFileSync(file, next);
      return modConfig;
    },
  ]);
}

module.exports = withLauncherLabel;
