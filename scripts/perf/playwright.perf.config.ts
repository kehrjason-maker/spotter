import { defineConfig, devices } from "@playwright/test";

// Messläufe (nicht Teil der normalen E2E-Suite): gegen `pnpm build && pnpm start` und lokales Supabase.
export default defineConfig({
  testDir: ".",
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", locale: "de-DE", timezoneId: "Europe/Berlin" },
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"], launchOptions: { executablePath: process.env.PW_CHROME_PATH || undefined } } }],
});
