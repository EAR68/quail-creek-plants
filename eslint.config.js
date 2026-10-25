// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const reactHooks = require('eslint-plugin-react-hooks');

// The React compiler Babel plugin enables this when reanimated is installed.
// The ESLint rules need the same types so shared-value writes are not frozen.
const reanimatedLint = {
  environment: {
    enableCustomTypeDefinitionForReanimated: true,
  },
};

const reanimatedRules = {};
for (const [name, rule] of Object.entries(reactHooks.rules)) {
  if (name === 'rules-of-hooks' || name === 'exhaustive-deps') continue;
  const recommended = reactHooks.configs.recommended.rules[`react-hooks/${name}`];
  if (!recommended || Array.isArray(recommended)) continue;
  const schema = rule.meta && rule.meta.schema;
  const acceptsOptions = Array.isArray(schema) && schema[0] && schema[0].additionalProperties === true;
  if (!acceptsOptions) continue;
  reanimatedRules[`react-hooks/${name}`] = [recommended, reanimatedLint];
}

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'src/vendor/maplibre-gl-5.6.1.ts'],
  },
  {
    rules: reanimatedRules,
  },
]);
