import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  use: {
    baseURL: "http://localhost:1420",
    viewport: { width: 1600, height: 900 },
    locale: "tr-TR",
  },
  webServer: { command: "pnpm dev", url: "http://localhost:1420", reuseExistingServer: true },
});
