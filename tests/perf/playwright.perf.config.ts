import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:1420",
    viewport: { width: 1600, height: 900 },
    // real GPU (ANGLE / D3D11) instead of SwiftShader, closer to WebView2 in the app
    launchOptions: { args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] },
  },
  webServer: { command: "pnpm dev", url: "http://localhost:1420", reuseExistingServer: true },
});
