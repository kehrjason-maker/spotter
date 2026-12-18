import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

/**
 * Startseite ist „Training“ (drei Tabs, kein „Heute“). Essen erfasst man unter „Ernährung“:
 * Mahlzeit → Suche/Manuell → speichern; Barcode ist dort eine Erfassungsart.
 */
test("Startseite Training, drei Tabs, Essen über Ernährung eintragen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("home");
  await login(page, u.email, u.password);
  await onboard(page);

  await expect(page).toHaveURL(/\/training/);
  const nav = page.locator("nav[aria-label='Hauptnavigation']:visible");
  await expect(nav.getByRole("link")).toHaveText(["Training", "Ernährung", "Fortschritt"]);
  // Kein zweites Ernährungs-Dashboard im Trainingstab
  await expect(page.getByRole("link", { name: "Barcode", exact: true })).toHaveCount(0);

  // Alte Links landen auf Training, ohne Schleife
  await page.goto("/today");
  await expect(page).toHaveURL(/\/training$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/training$/);

  await nav.getByRole("link", { name: "Ernährung" }).click();
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/nutrition\/add/);
  await expect(page.getByLabel("Lebensmittel suchen")).toBeVisible();
  await page.getByRole("button", { name: "Manuell eintragen" }).click();
  const sheet = page.getByRole("dialog", { name: "Manuell eintragen" });
  await sheet.getByLabel("Bezeichnung").fill("Skyr mit Beeren");
  await sheet.getByLabel("Kalorien (kcal)").fill("220");
  await sheet.getByLabel("Protein (g)").fill("25");
  await sheet.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await page.getByTestId("save-selection").click();
  await expect.poll(async () => (await admin().from("food_logs").select("id").eq("user_id", u.id)).data?.length, { timeout: 15000 }).toBe(1);

  await page.getByRole("link", { name: "Zu Mittagessen hinzufügen" }).filter({ visible: true }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await expect(page.getByRole("tab", { name: "Barcode" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Barcode eingeben")).toBeVisible();
});
