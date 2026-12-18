import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { saveSelection } from "./nutrition-helpers";

test("Barcode eingeben, unbekanntes Produkt selbst anlegen, Ziel anpassen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("food-tools");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");

  // Bekannter Barcode (ohne Kamera: manuelle Eingabe im Scanner)
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await page.getByLabel("Barcode eingeben").fill("4006381333931");
  await page.getByRole("button", { name: "Suchen" }).click();
  const detail = page.getByRole("dialog", { name: "High Protein Pudding Schoko" });
  await expect(detail).toBeVisible();
  await detail.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(page.getByTestId("save-selection")).toContainText("150 kcal");
  await saveSelection(page);
  await expect(page.getByTestId("meal-breakfast")).toContainText("150");

  // Unbekannter Barcode → eigenes Lebensmittel (landet direkt in der Auswahl)
  await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await page.getByLabel("Barcode eingeben").fill("4000000000013");
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(page.getByText(/Produkt nicht gefunden/)).toBeVisible();
  await page.getByRole("button", { name: "Eigenes Lebensmittel mit diesem Barcode anlegen" }).click();
  await page.getByLabel("Name").fill("Proteinriegel Haselnuss");
  await page.getByLabel("Kalorien (kcal)").fill("380");
  await page.getByLabel("Protein (g)").fill("30");
  await page.getByLabel("Kohlenhydrate (g)").fill("35");
  await page.getByLabel("Fett (g)").fill("12");
  await page.locator("#uf-portion").fill("Riegel");
  await page.locator("#uf-portion-g").fill("50");
  await page.getByRole("button", { name: "Lebensmittel speichern" }).click();
  await expect(page.getByTestId("save-selection")).toContainText("190 kcal");
  await saveSelection(page);
  await expect(page.getByTestId("meal-snack")).toContainText("190");
  const { data: own } = await admin().from("foods").select("owner_id, source, barcode").eq("barcode", "4000000000013").eq("owner_id", u.id);
  expect(own).toEqual([{ owner_id: u.id, source: "user", barcode: "4000000000013" }]);

  // Ungültige Prüfziffer wird abgefangen
  await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
  await page.getByRole("tab", { name: "Barcode" }).click();
  await page.getByLabel("Barcode eingeben").fill("4000000000014");
  await page.getByRole("button", { name: "Suchen" }).click();
  await expect(page.getByText(/Prüfziffer/)).toBeVisible();
  await page.getByRole("button", { name: "Schließen" }).click();
  await expect(page).toHaveURL(/\/nutrition$/);

  // Manuelles Ziel (unter „Ziele und Einstellungen“): unsichere Werte blockiert, gültige gespeichert
  await page.getByRole("link", { name: "Ziele und Einstellungen" }).click();
  await page.getByText("Ziel ändern", { exact: true }).filter({ visible: true }).click();
  await page.locator("#t-kcal").fill("1000");
  await expect(page.getByText(/kein Ziel unter 1200 kcal/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ziel ab heute übernehmen" })).toBeDisabled();
  await page.locator("#t-kcal").fill("2500");
  await page.getByRole("button", { name: "Ziel ab heute übernehmen" }).click();
  await expect(page.getByText("Neues Ziel gilt ab heute.", { exact: false })).toBeVisible();
  await page.goto("/nutrition");
  await expect(page.getByText("Ziel 2.500 kcal")).toBeVisible();
  const { data: targets } = await admin().from("nutrition_targets").select("kcal, method").eq("user_id", u.id).order("created_at");
  expect(targets?.at(-1)).toEqual({ kcal: 2500, method: "manual" });
});
