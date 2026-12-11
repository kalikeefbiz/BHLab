import { defineConfig, devices } from "@playwright/test";

// BH Lab end-to-end regression checks (docs/TESTING.md). Builds are served by `vite preview`. WebGL runs on
// SwiftShader in headless Chromium; specs tagged @gl need it and run on Chromium only. PW_CHROMIUM may name
// a Chromium binary when Playwright's own isn't installed.
const port = process.env.PLAYWRIGHT_PORT || "4320";
const chromiumLaunch = {
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
};
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  timeout: 120_000,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: `http://127.0.0.1:${port}/`, trace: "off" },
  projects: [
    { name: "desktop-chromium", use: { viewport: { width: 1440, height: 900 }, launchOptions: chromiumLaunch } },
    { name: "iphone-chromium", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", launchOptions: chromiumLaunch } },
    ...(process.env.BH_WEBKIT ? [{ name: "iphone-webkit", grepInvert: /@gl/, use: { ...devices["iPhone 13"] } }] : []),
  ],
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
  },
});
