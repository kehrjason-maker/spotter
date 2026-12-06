import { defineConfig, devices } from "@playwright/test";

const executablePath = process.env.PW_CHROME_PATH || undefined;
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/**
 * E2E-Tests laufen gegen einen laufenden Build (pnpm build && pnpm start)
 * und den lokalen Supabase-Stack (pnpm supabase start).
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL, trace: "retain-on-failure", locale: "de-DE", timezoneId: "Europe/Berlin" },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions: { executablePath } } },
    { name: "small-phone", use: { ...devices["iPhone SE"], defaultBrowserType: "chromium", launchOptions: { executablePath } }, grep: /@mobile/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath } }, grep: /@desktop/ },
  ],
});
