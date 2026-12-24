import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 4173);

/** Run `pnpm build` first. These tests use the production build, the same thing visitors get. */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  // These browsers draw the slice without a graphics card, which is slow when the computer is busy.
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
    // Set PLAYWRIGHT_CHANNEL=chrome to use the Chrome you already have instead of downloading a browser.
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: `pnpm start -p ${port}`, port, reuseExistingServer: !process.env.CI },
});
