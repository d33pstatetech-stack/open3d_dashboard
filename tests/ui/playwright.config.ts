import { defineConfig } from "@playwright/test";

/**
 * Headless UI smoke against the REAL server and the REAL geomeshy binary
 * (specs/07 section 10.6). The server is started by the verification script,
 * so there is no webServer here.
 */
export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.CONTROL_PLANE_URL ?? "http://127.0.0.1:4317",
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  projects: [{ name: "chromium", use: {
    browserName: "chromium",
    ...(process.env.CONTROL_PLANE_BROWSER_CHANNEL ? { channel: process.env.CONTROL_PLANE_BROWSER_CHANNEL } : {}),
  } }],
});
