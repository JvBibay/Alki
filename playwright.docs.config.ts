import { defineConfig } from "@playwright/test";

// Makes the README screenshots and demo video (npm run docs:media). Needs Chrome and ffmpeg.
export default defineConfig({
  testDir: "./scripts/docs",
  timeout: 240_000,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    actionTimeout: 15_000,
    baseURL: "http://localhost:3111",
    channel: "chrome",
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme: "dark",
  },
  webServer: {
    command: "npm run dev -- -p 3111",
    url: "http://localhost:3111",
    reuseExistingServer: true,
    timeout: 120_000,
    env: { NEXT_PUBLIC_REQUIRE_LOGIN: "false" },
  },
});
