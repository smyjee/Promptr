import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against the production build served on :4173 with
 * the real dist/_headers (scripts/serve-dist.mjs). There is only one build:
 * Promptr has no analytics or other build-time variants.
 */
export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results/playwright",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:4173", trace: "retain-on-failure" },
  webServer: {
    command: "npx vite build --logLevel error && node scripts/serve-dist.mjs 4173",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
