import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Barcode eingeben, unbekanntes Produkt selbst anlegen, Ziel anpassen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("food-tools");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  const sheet = page.getByRole("dialog");

  // Bekannter Barcode (ohne Kamera: manuelle Eingabe im Scanner)
  await page.getByRole("button", { name: "Zu Frühstück hinzufügen" }).click();
  await sheet.getByRole("radio", { name: "Scannen" }).click();
  await sheet.getByLabel("Barcode eingeben").fill("4006381333931");
  await sheet.getByRole("button", { name: "Suchen" }).click();
  await expect(sheet.getByText("High Protein Pudding Schoko")).toBeVisible();
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByRole("region", { name: "Frühstück" }).getByText("150", { exact: true })).toBeVisible();

  // Unbekannter Barcode → eigenes Lebensmittel
  await page.getByRole("button", { name: "Zu Snacks hinzufügen" }).click();
  await sheet.getByRole("radio", { name: "Scannen" }).click();
  await sheet.getByLabel("Barcode eingeben").fill("4000000000013");
  await sheet.getByRole("button", { name: "Suchen" }).click();
  await expect(sheet.getByText(/Produkt nicht gefunden/)).toBeVisible();
  await sheet.getByRole("button", { name: "Eigenes Lebensmittel mit diesem Barcode anlegen" }).click();
  await sheet.getByLabel("Name").fill("Proteinriegel Haselnuss");
  await sheet.getByLabel("Kalorien (kcal)").fill("380");
  await sheet.getByLabel("Protein (g)").fill("30");
  await sheet.getByLabel("Kohlenhydrate (g)").fill("35");
  await sheet.getByLabel("Fett (g)").fill("12");
  await sheet.locator("#uf-portion").fill("Riegel");
  await sheet.locator("#uf-portion-g").fill("50");
  await sheet.getByRole("button", { name: "Lebensmittel speichern" }).click();
  await expect(sheet.getByText("Entspricht 50 g.")).toBeVisible();
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  await expect(page.getByRole("region", { name: "Snacks" }).getByText("190", { exact: true })).toBeVisible();
  const { data: own } = await admin().from("foods").select("owner_id, source, barcode").eq("barcode", "4000000000013").eq("owner_id", u.id);
  expect(own).toEqual([{ owner_id: u.id, source: "user", barcode: "4000000000013" }]);

  // Ungültige Prüfziffer wird abgefangen
  await page.getByRole("button", { name: "Zu Snacks hinzufügen" }).click();
  await sheet.getByRole("radio", { name: "Scannen" }).click();
  await sheet.getByLabel("Barcode eingeben").fill("4000000000014");
  await sheet.getByRole("button", { name: "Suchen" }).click();
  await expect(sheet.getByText(/Prüfziffer/)).toBeVisible();
  await sheet.getByRole("button", { name: "Schließen" }).click();

  // Manuelles Ziel: unsichere Werte blockiert, gültige gespeichert
  await page.getByText("Ziel ändern", { exact: true }).filter({ visible: true }).click();
  await page.locator("#t-kcal").fill("1000");
  await expect(page.getByText(/kein Ziel unter 1200 kcal/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Ziel ab heute übernehmen" })).toBeDisabled();
  await page.locator("#t-kcal").fill("2500");
  await page.getByRole("button", { name: "Ziel ab heute übernehmen" }).click();
  await expect(page.getByText("Neues Ziel gilt ab heute.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tagessumme" }).getByText("/ 2.500 kcal")).toBeVisible();
  const { data: targets } = await admin().from("nutrition_targets").select("kcal, method").eq("user_id", u.id).order("created_at");
  expect(targets?.at(-1)).toEqual({ kcal: 2500, method: "manual" });
});
