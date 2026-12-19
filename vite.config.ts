import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./", // so the page works in a GitHub Pages subfolder
  build: { target: "es2022", chunkSizeWarningLimit: 700 },
  test: { include: ["tests/**/*.test.ts"] },
});
