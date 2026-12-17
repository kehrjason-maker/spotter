import { expect, test } from "@playwright/test";
import { createConfirmedUser, login, onboard } from "./helpers";
import { saveSelection } from "./nutrition-helpers";

// Eigene Portion („1 Scoop“) anlegen, verwenden, als letzte Menge vorschlagen und wieder entfernen.
test("Eigene Portionen und zuletzt genutzte Menge @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("portion");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByText(/^Heute, /)).toBeVisible();

  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  await page.getByLabel("Lebensmittel suchen").fill("Haferflocken");
  await page.getByRole("button", { name: "Haferflocken: Details" }).click();
  const sheet = page.getByRole("dialog", { name: "Haferflocken" });
  await sheet.getByRole("button", { name: "Eigene Portion anlegen" }).click();
  await sheet.getByLabel("Bezeichnung").fill("1 Scoop");
  await sheet.getByRole("button", { name: "Portion speichern" }).click();
  await expect(sheet.getByText("Bitte die Menge in Gramm angeben.")).toBeVisible();
  await sheet.getByLabel("Menge in g").fill("40");
  await sheet.getByRole("button", { name: "Portion speichern" }).click();
  await expect(sheet.getByLabel("Einheit").locator("option:checked")).toHaveText(/1 Scoop \(40 g\)/);
  await sheet.getByLabel("Menge", { exact: true }).fill("2");
  await expect(sheet.getByText("Entspricht 80 g.")).toBeVisible();
  await sheet.getByRole("button", { name: "Hinzufügen", exact: true }).click();
  await expect(page.getByTestId("selection-count")).toHaveText("1");
  await saveSelection(page);

  // Zweites Mal: zuletzt genutzte Portion und Menge sind vorausgewählt (auch direkt mit Plus)
  await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
  await page.getByLabel("Lebensmittel suchen").fill("Haferflocken");
  await expect(page.getByRole("button", { name: "Haferflocken: Details" })).toContainText("2 × 1 Scoop · 80 g");
  await page.getByRole("button", { name: "Haferflocken: Details" }).click();
  await expect(sheet.getByLabel("Einheit").locator("option:checked")).toHaveText(/1 Scoop/);
  await expect(sheet.getByLabel("Menge", { exact: true })).toHaveValue("2");

  // Nach dem Neuladen weiterhin vorhanden, dann entfernen
  await page.reload();
  await page.getByLabel("Lebensmittel suchen").fill("Haferflocken");
  await page.getByRole("button", { name: "Haferflocken: Details" }).click();
  await expect(sheet.getByLabel("Einheit").locator("option", { hasText: "1 Scoop" })).toHaveCount(1);
  await sheet.getByLabel("Einheit").selectOption({ label: "1 Scoop (40 g)" });
  await sheet.getByRole("button", { name: "„1 Scoop“ entfernen" }).click();
  await expect(sheet.getByLabel("Einheit").locator("option", { hasText: "1 Scoop" })).toHaveCount(0);
});
