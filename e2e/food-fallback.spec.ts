import { expect, test } from "@playwright/test";
import { createConfirmedUser, login, onboard } from "./helpers";
import { saveSelection } from "./nutrition-helpers";

// Regression Live-Test: Banane muss auch bei Open-Food-Facts-Ausfall auffindbar sein,
// manuelle Eingabe ist direkt erreichbar, widersprüchliche Werte werden abgefangen, manuelle Einträge sind bearbeitbar.
test("Lebensmittelsuche bei OFF-Ausfall, manuelle Eingabe prüfen und bearbeiten @mobile", async ({ page, context }) => {
  const u = await createConfirmedUser("fallback");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByText(/^Heute, /)).toBeVisible();

  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  const search = page.getByLabel("Lebensmittel suchen");
  await search.fill("Banane");
  // Grunddaten sofort sichtbar, ohne Online-Suche
  const banane = page.getByRole("button", { name: "Banane: Details" });
  await expect(banane).toBeVisible();
  // Open Food Facts fällt aus (Mock antwortet mit 503)
  await page.getByRole("button", { name: "Weitere Produkte online suchen" }).click();
  await expect(page.getByText(/Open Food Facts ist gerade nicht erreichbar/)).toBeVisible();
  await expect(banane).toBeVisible();
  await page.getByRole("button", { name: "Banane auswählen" }).click(); // 1 mittelgroße Banane (118 g)
  // Mehrere Lebensmittel am Stück: neue Suche, Auswahl bleibt
  await search.fill("Apfel");
  await page.getByRole("button", { name: "Apfel, mit Schale auswählen" }).click();
  await expect(page.getByTestId("selection-count")).toHaveText("2");
  await expect(page.getByTestId("save-selection")).toContainText("200 kcal"); // 105 + 95
  await saveSelection(page);
  const breakfast = page.getByTestId("meal-breakfast");
  await expect(breakfast).toContainText("Banane, Apfel, mit Schale");
  await expect(breakfast).toContainText("200");

  // Auch ganz ohne Server (offline) bleibt die Suche nach Grundnahrungsmitteln möglich
  await page.getByRole("link", { name: "Zu Snacks hinzufügen" }).click();
  await expect(page.getByRole("heading", { name: "Snacks" })).toBeVisible();
  await context.setOffline(true);
  await search.fill("Haferflocken");
  await expect(page.getByRole("button", { name: /^Haferflocken.*Details$/ }).first()).toBeVisible();
  await context.setOffline(false);

  // Manuelle Eingabe direkt aus der Suche, Suchbegriff wird übernommen
  await search.fill("Protein-Riegel Restaurant");
  await page.getByRole("button", { name: "Manuell eintragen" }).click();
  const sheet = page.getByRole("dialog", { name: "Manuell eintragen" });
  await expect(sheet.getByLabel("Bezeichnung")).toHaveValue("Protein-Riegel Restaurant");
  await sheet.getByLabel("Kalorien (kcal)").fill("0");
  await sheet.getByLabel("Protein (g)").fill("20");
  await sheet.getByLabel("Kohlenhydrate (g)").fill("15");
  await sheet.getByLabel("Fett (g)").fill("5");
  await sheet.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await expect(sheet.getByText(/0 kcal passen nicht zu den Makros/)).toBeVisible();
  // Kalorien leer lassen ist erlaubt (fehlender Wert)
  await sheet.getByLabel("Kalorien (kcal)").fill("");
  await sheet.getByRole("button", { name: "Zur Auswahl hinzufügen" }).click();
  await saveSelection(page);
  await expect(page.getByTestId("meal-snack")).toContainText("Protein-Riegel Restaurant");

  // Nachträglich bearbeiten (Mahlzeit öffnen → Eintrag antippen)
  await page.getByRole("link", { name: "Snacks öffnen" }).click();
  await page.getByRole("button", { name: "Protein-Riegel Restaurant bearbeiten" }).click();
  const detail = page.getByRole("dialog", { name: "Protein-Riegel Restaurant" });
  await expect(detail.getByLabel("Protein (g)")).toHaveValue("20");
  await detail.getByLabel("Kalorien (kcal)").fill("185");
  await detail.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByRole("button", { name: "Protein-Riegel Restaurant bearbeiten" })).toContainText("185 kcal");
});

test("Löschen mit kurzer Bestätigung und Rückgängig @mobile", async ({ page }) => {
  const u = await createConfirmedUser("undo");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Zu Frühstück hinzufügen" }).click();
  await page.getByLabel("Lebensmittel suchen").fill("Banane");
  await page.getByRole("button", { name: "Banane auswählen" }).click();
  await saveSelection(page);
  await page.getByRole("link", { name: "Frühstück öffnen" }).click();
  const row = page.getByRole("button", { name: "Banane bearbeiten" });
  await row.click();
  const detail = page.getByRole("dialog", { name: "Banane" });
  await detail.getByRole("button", { name: "Löschen" }).click();
  await detail.getByRole("alertdialog").getByRole("button", { name: "Löschen" }).click();
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Frühstück ist noch leer")).toBeVisible();
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(row).toBeVisible();
  // Nach dem Neuladen (Server) weiterhin vorhanden
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.getByRole("button", { name: "Banane bearbeiten" })).toBeVisible();
  // Coach ist per Feature Flag ausgeblendet (src/config/features.ts): kein Link, Seite nicht erreichbar
  await page.goto("/nutrition");
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Coach" })).toHaveCount(0);
  await page.goto("/profile");
  await expect(page.getByRole("link", { name: /KI-Coach/ })).toHaveCount(0);
});
