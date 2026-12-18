import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { unitRow } from "./workout-helpers";

/**
 * Tabwechsel (Jasons Vorgabe 2026-12-08): Bereits besuchte Tabs erscheinen sofort mit dem letzten
 * Stand, ohne „Wird geladen“. Nach einer Änderung (Satz, Essen, Gewicht) zeigen die betroffenen Tabs
 * direkt den neuen Stand.
 */

test.use({ actionTimeout: 10_000 });

async function instrument(page: Page) {
  await page.addInitScript(() => {
    const visible = (el: Element) => el.getClientRects().length > 0;
    (window as unknown as { __measure: (p: string) => void }).__measure = (path: string) => {
      const t0 = performance.now();
      const r = { skeleton: false, ready: null as number | null };
      (window as unknown as { __result: typeof r }).__result = r;
      const tick = () => {
        if (location.pathname === path) {
          const busy = [...document.querySelectorAll("main [aria-busy='true']")].some(visible);
          if (busy) r.skeleton = true;
          const text = [...document.querySelectorAll("main")].map((m) => (m as HTMLElement).innerText).join("").length;
          if (!busy && text > 300 && [...document.querySelectorAll("main h1")].some(visible)) {
            r.ready = performance.now() - t0;
            return;
          }
        }
        if (performance.now() - t0 < 15_000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
  });
}

async function switchTab(page: Page, name: string, path: string) {
  await page.evaluate((p) => (window as unknown as { __measure: (p: string) => void }).__measure(p), path);
  await page.locator("nav[aria-label='Hauptnavigation']:visible").getByRole("link", { name, exact: true }).click();
  await page.waitForFunction(() => (window as unknown as { __result: { ready: number | null } }).__result.ready !== null, null, { timeout: 15_000 });
  return page.evaluate(() => (window as unknown as { __result: { skeleton: boolean; ready: number } }).__result);
}

const TABS = [
  ["Training", "/training"],
  ["Ernährung", "/nutrition"],
  ["Fortschritt", "/progress"],
] as const;

test("Tabwechsel: besuchte Tabs sofort ohne Ladeplatzhalter, nach Änderungen aktuell @mobile @desktop", async ({ page }) => {
  test.setTimeout(120_000);
  await instrument(page);
  const u = await createConfirmedUser("tabs");
  await login(page, u.email, u.password);
  await onboard(page);
  await admin().from("training_days").update({ weekday: null }).eq("user_id", u.id);
  const { data: days } = await admin().from("training_days").select("name, position").eq("user_id", u.id).order("position");
  const [first, second] = [days![0].name, days![1].name];

  await page.goto("/training");
  await expect(page.getByRole("button", { name: `${first} starten` })).toBeVisible();
  // Erster Durchgang besucht alle Tabs, der zweite muss ohne Platzhalter auskommen.
  for (const [name, path] of TABS) await switchTab(page, name, path);
  await page.waitForTimeout(500);
  for (const [name, path] of TABS) {
    const r = await switchTab(page, name, path);
    expect(r.skeleton, `${name}: Ladeplatzhalter beim erneuten Besuch`).toBe(false);
    expect(r.ready, `${name}: sichtbar nach ${Math.round(r.ready)} ms`).toBeLessThan(1_000);
  }

  // Gewicht unter „Fortschritt · Gewicht“ eintragen → der Eintrag erscheint sofort.
  // Versteckt gehaltene Tabs (<Activity>) bleiben im DOM: nur sichtbare Elemente ansprechen.
  await page.getByRole("tab", { name: "Gewicht" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Gewicht eintragen" }).filter({ visible: true }).click();
  const weight = page.getByLabel("Gewicht in kg").filter({ visible: true });
  await weight.fill("81,3");
  await weight.press("Enter");
  await expect.poll(async () => (await admin().from("weight_logs").select("weight_kg").eq("user_id", u.id).eq("weight_kg", 81.3)).data?.length, { timeout: 10_000 }).toBe(1);
  await expect(page.getByText(/81,3/).filter({ visible: true }).first()).toBeVisible();
  await switchTab(page, "Training", "/training");
  await switchTab(page, "Fortschritt", "/progress");
  await expect(page.getByText(/81,3/).filter({ visible: true }).first()).toBeVisible({ timeout: 200 });

  // Essen auf „Ernährung“ eintragen → die Übersicht zählt es sofort mit.
  await switchTab(page, "Ernährung", "/nutrition");
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Manuell eintragen" }).click();
  const sheet = page.getByRole("dialog", { name: "Manuell eintragen" });
  await sheet.getByLabel("Bezeichnung").fill("Tabtest-Skyr");
  await sheet.getByLabel("Kalorien (kcal)").fill("333");
  await sheet.getByLabel("Protein (g)").fill("30");
  await sheet.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await page.getByTestId("save-selection").click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id)).data?.length, { timeout: 15_000 }).toBe(1);
  await expect(page.getByTestId("kcal-eaten").filter({ visible: true })).toHaveText(/^333\s*kcal/);

  // Training mit einem Satz speichern → „Training“ zeigt den neuen Stand.
  await switchTab(page, "Training", "/training");
  await page.getByRole("button", { name: `${first} starten` }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/workout$/);
  const card = page.locator("main section").first();
  const ex = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(`${ex}, Satz 1: Gewicht in kg`, { exact: true }).fill("40");
  await card.getByLabel(`${ex}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${ex}, Satz 1 erledigt` }).click();
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15_000 });
  await switchTab(page, "Training", "/training");
  await expect(page.getByText("Teilweise absolviert", { exact: true }).filter({ visible: true }).first()).toBeVisible({ timeout: 200 });
  await expect(unitRow(page, second).getByText("Als Nächstes")).toBeVisible({ timeout: 200 });
});
