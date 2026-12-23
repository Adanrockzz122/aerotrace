import { defineConfig } from "@playwright/test";

// Runs against a real AeroTrace: database, vision model and language model included.
// Start it first with `uv run aerotrace serve`. Needs AEROTRACE_DEMO_PASSWORD in the environment.
export default defineConfig({
  testDir: "e2e",
  timeout: 300_000,
  workers: 1,
  outputDir: "../test-results",
  use: {
    // PW_BROWSER=firefox or webkit runs the public tests in another engine.
    browserName: (process.env.PW_BROWSER ?? "chromium") as "chromium" | "firefox" | "webkit",
    baseURL: process.env.AEROTRACE_URL ?? "http://127.0.0.1:8000",
    viewport: { width: 1360, height: 850 },
    screenshot: "only-on-failure",
  },
});
