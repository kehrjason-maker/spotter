import { expect, type Page } from "@playwright/test";

/** Ernährung 2.0: Plus einer Mahlzeit → manuell eintragen → speichern (zurück zur Übersicht). */
export async function addManual(page: Page, meal: string, v: { name: string; kcal?: string; protein?: string }) {
  await page.getByRole("link", { name: `Zu ${meal} hinzufügen` }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: meal })).toBeVisible();
  await page.getByRole("button", { name: "Manuell eintragen" }).click();
  const sheet = page.getByRole("dialog", { name: "Manuell eintragen" });
  await sheet.getByLabel("Bezeichnung").fill(v.name);
  if (v.kcal) await sheet.getByLabel("Kalorien (kcal)").fill(v.kcal);
  if (v.protein) await sheet.getByLabel("Protein (g)").fill(v.protein);
  await sheet.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await page.getByTestId("save-selection").click();
  await expect(page).toHaveURL(/\/nutrition(\?date=[\d-]+)?$/);
}

/** Auswahl in der Erfassung speichern und auf die Übersicht warten. */
export async function saveSelection(page: Page) {
  await page.getByTestId("save-selection").click();
  await expect(page).toHaveURL(/\/nutrition(\?date=[\d-]+)?$/);
}
