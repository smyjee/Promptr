import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against production builds served with the real
 * dist/_headers (scripts/serve-dist.mjs):
 *  - :4173  default build (analytics off), what most visitors' privacy looks like
 *  - :4174  build with VITE_ANALYTICS_ENABLED=true, to prove analytics carry no content
 */
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results/playwright",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  webServer: [
    {
      command: "npx vite build --logLevel error && node scripts/serve-dist.mjs 4173",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "BUILD_OUT_DIR=dist-analytics VITE_ANALYTICS_ENABLED=true npx vite build --logLevel error && DIST_DIR=dist-analytics node scripts/serve-dist.mjs 4174",
      url: "http://localhost:4174",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
