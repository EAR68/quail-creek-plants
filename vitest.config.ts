import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  tsconfig: path.resolve(__dirname, "tsconfig.vitest.json"),
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
