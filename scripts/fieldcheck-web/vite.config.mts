import path from "node:path";
import { defineConfig } from "vite";

const root = path.resolve(__dirname, "../..");
export default defineConfig({
  root: __dirname,
  define: {
    __DEV__: "false",
    "process.env.EXPO_PUBLIC_SUPABASE_URL": JSON.stringify("https://harness.invalid"),
    "process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY": JSON.stringify("sb_publishable_harness"),
    "process.env.EXPO_PUBLIC_CATALOG_SOURCE": JSON.stringify("bundled"),
    "process.env.EXPO_OS": JSON.stringify("web"),
    "process.env.NODE_ENV": JSON.stringify("production"),
    global: "globalThis",
  },
  resolve: {
    extensions: [".web.tsx", ".web.ts", ".tsx", ".ts", ".web.js", ".js", ".mjs", ".json"],
    alias: [
      { find: /^react-native$/, replacement: "react-native-web" },
      { find: "expo-location", replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "expo-network", replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "expo-image-picker", replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "expo-image-manipulator", replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "expo-file-system", replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "expo-image", replacement: path.resolve(__dirname, "image-stub.tsx") },
      { find: /^expo-modules-core$/, replacement: path.resolve(__dirname, "stubs.ts") },
      { find: "@", replacement: path.resolve(root, "src") },
    ],
  },
  esbuild: { jsx: "automatic" },
  optimizeDeps: { esbuildOptions: { resolveExtensions: [".web.js", ".js", ".ts", ".tsx"], loader: { ".js": "jsx" } } },
  build: { outDir: process.env.FIELDCHECK_OUT || "/tmp/fieldcheck-web-out", emptyOutDir: true, minify: false },
  logLevel: "warn",
});
