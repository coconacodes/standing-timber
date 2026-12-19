import { defineConfig } from "@playwright/test";

// Runs against the built page, with the city's hosts answered from tests/fixtures/city.json.
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  workers: 3, // each page draws in 3D, so more than this slows them all down
  timeout: 40_000,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ["--enable-gpu", "--ignore-gpu-blocklist"] },
  },
  webServer: {
    command: "npx vite build --logLevel error && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
  },
});
