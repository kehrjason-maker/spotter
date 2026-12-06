import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { createConfirmedUser, login, onboard } from "./helpers";

const breakfastRegion = (page: Page) => page.getByRole("region", { name: "Frühstück" });

// Regression Live-Test: Banane muss auch bei Open-Food-Facts-Ausfall auffindbar sein,
// manuelle Eingabe ist direkt erreichbar, widersprüchliche Werte werden abgefangen, manuelle Einträge sind bearbeitbar.
test("Lebensmittelsuche bei OFF-Ausfall, manuelle Eingabe prüfen und bearbeiten @mobile", async ({ page, context }) => {
  const u = await createConfirmedUser("fallback");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await expect(page.getByText(/^Heute, /)).toBeVisible();

  await page.getByRole("button", { name: "Zu Frühstück hinzufügen" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Lebensmittel suchen").fill("Banane");
  // Grunddaten sofort sichtbar, ohne Online-Suche
  await expect(sheet.getByRole("button", { name: /^Banane Grunddaten \(USDA\)/ })).toBeVisible();
  // Open Food Facts fällt aus (Mock antwortet mit 503)
  await sheet.getByRole("button", { name: /in Open Food Facts suchen/ }).click();
  await expect(sheet.getByText(/Open Food Facts ist gerade nicht erreichbar\. Grundnahrungsmittel/)).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Banane Grunddaten \(USDA\)/ })).toBeVisible();
  await sheet.getByRole("button", { name: /^Banane Grunddaten \(USDA\)/ }).click();
  await expect(sheet.getByLabel("Einheit")).toHaveValue("0"); // 1 mittelgroße Banane (118 g)
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  // Blatt bleibt offen: mehrere Lebensmittel am Stück erfassen
  await expect(sheet.getByRole("status").getByText(/Banane eingetragen/)).toBeVisible();
  await sheet.getByLabel("Lebensmittel suchen").fill("Apfel");
  await sheet.getByRole("button", { name: /^Apfel, mit Schale/ }).click();
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await expect(sheet.getByRole("status").getByText(/2 Lebensmittel eingetragen/)).toBeVisible();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  await expect(breakfastRegion(page).getByRole("button", { name: /Apfel, mit Schale bearbeiten/ })).toBeVisible();
  const breakfast = page.getByRole("region", { name: "Frühstück" });
  await expect(breakfast.getByRole("button", { name: /Banane bearbeiten/ })).toBeVisible();
  await expect(breakfast.getByText("105", { exact: true })).toBeVisible(); // 89 kcal × 1,18

  // Auch ganz ohne Server (offline) bleibt die Suche nach Grundnahrungsmitteln möglich
  await page.getByRole("button", { name: "Zu Snacks hinzufügen" }).click();
  await context.setOffline(true);
  await sheet.getByLabel("Lebensmittel suchen").fill("Haferflocken");
  await expect(sheet.getByRole("button", { name: /^Haferflocken/ }).first()).toBeVisible();
  await context.setOffline(false);

  // Manuelle Eingabe direkt aus der Suche, Suchbegriff wird übernommen
  await sheet.getByLabel("Lebensmittel suchen").fill("Protein-Riegel Restaurant");
  await sheet.getByRole("button", { name: "Manuell eintragen" }).click();
  await expect(sheet.getByLabel("Bezeichnung")).toHaveValue("Protein-Riegel Restaurant");
  await sheet.getByLabel("Kalorien (kcal)").fill("0");
  await sheet.getByLabel("Protein (g)").fill("20");
  await sheet.getByLabel("Kohlenhydrate (g)").fill("15");
  await sheet.getByLabel("Fett (g)").fill("5");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect(sheet.getByText(/0 kcal passen nicht zu den Makros/)).toBeVisible();
  // Kalorien leer lassen ist erlaubt (fehlender Wert)
  await sheet.getByLabel("Kalorien (kcal)").fill("");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  const snacks = page.getByRole("region", { name: "Snacks" });
  await expect(snacks.getByRole("button", { name: /Protein-Riegel Restaurant bearbeiten/ })).toBeVisible();

  // Nachträglich bearbeiten
  await snacks.getByRole("button", { name: /Protein-Riegel Restaurant bearbeiten/ }).click();
  await expect(sheet.getByLabel("Protein (g)")).toHaveValue("20");
  await sheet.getByLabel("Kalorien (kcal)").fill("185");
  await sheet.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(snacks.getByText("185", { exact: true })).toBeVisible();
});

test("Löschen ohne Rückfrage, aber mit Rückgängig @mobile", async ({ page }) => {
  const u = await createConfirmedUser("undo");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Zu Frühstück hinzufügen" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Lebensmittel suchen").fill("Banane");
  await sheet.getByRole("button", { name: /^Banane Grunddaten/ }).click();
  await sheet.getByRole("button", { name: "Hinzufügen" }).click();
  await sheet.getByRole("button", { name: "Fertig" }).click();
  const breakfast = breakfastRegion(page);
  await breakfast.getByRole("button", { name: /Banane bearbeiten/ }).click();
  await sheet.getByRole("button", { name: "Löschen" }).click();
  await expect(breakfast.getByRole("button", { name: /Banane bearbeiten/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Rückgängig" }).click();
  await expect(breakfast.getByRole("button", { name: /Banane bearbeiten/ })).toBeVisible();
  // Nach dem Neuladen (Server) weiterhin vorhanden
  await expect(page.getByText("Wird gespeichert …")).toHaveCount(0, { timeout: 10000 });
  await page.reload();
  await expect(breakfastRegion(page).getByRole("button", { name: /Banane bearbeiten/ })).toBeVisible();
  // Coach ist nicht mehr in der Hauptnavigation, aber über das Profil erreichbar
  await expect(page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Coach" })).toHaveCount(0);
  await page.goto("/profile");
  await page.getByRole("link", { name: /KI-Coach/ }).click();
  await expect(page).toHaveURL(/\/coach/);
});
