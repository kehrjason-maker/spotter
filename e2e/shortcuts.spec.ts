import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { unitRow } from "./workout-helpers";

/**
 * Bedienwege aus Jasons Live-Test (2026-12-07): Schnellzugriffe müssen bei jedem Klick ans Ziel führen.
 * Läuft ohne KI-Anbieter (Foto-Erfassung muss dann vorab als nicht verfügbar erkennbar sein).
 */

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name }).first();

test("Flexibler Plan: Heute bietet die nächste Einheit an, Haken hakt nur ab, Speichern ohne Fehlerton @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("flex");
  await login(page, u.email, u.password);
  await onboard(page);
  // Alle Tage flexibel machen (wie bei importierten Plänen ohne Wochentage)
  const { error } = await admin().from("training_days").update({ weekday: null }).eq("user_id", u.id);
  expect(error).toBeNull();
  const { data: days } = await admin().from("training_days").select("name, position").eq("user_id", u.id).order("position");
  const first = days![0].name;
  const second = days![1].name;

  await page.goto("/today");
  await expect(page.getByText("Nächste Einheit", { exact: true })).toBeVisible();
  await expect(page.getByText("Ruhetag")).toHaveCount(0);
  await expect(page.getByText(`0 von ${days!.length} Einheiten vollständig`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Freies Training starten" })).toBeVisible();
  await page.getByRole("button", { name: `${first} starten` }).click();
  await expect(page).toHaveURL(/\/workout$/);

  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  // Schneller Doppelklick: Satz bleibt erledigt, Pause läuft
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).dblclick();
  const done = card.getByRole("button", { name: `${name}, Satz 1 abgehakt` });
  await expect(done).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Überspringen" }).click();

  // Rückgängig ist eine eigene Aktion: späterer Tipp öffnet das Satzmenü
  await page.waitForTimeout(1600);
  await done.click();
  await page.getByRole("dialog", { name: "Satz abgehakt" }).getByRole("button", { name: "Satz wieder öffnen" }).click();
  await expect(card.getByRole("button", { name: `${name}, Satz 1 erledigt` })).toHaveAttribute("aria-pressed", "false");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();
  await expect(done).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Überspringen" }).click();

  // Speichern online: keine Offline-Warnung, direkt zur Auswertung
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect(page.getByText(/sobald du online bist|wieder online bist/)).toHaveCount(0);

  // Rotation: als Nächstes kommt der zweite flexible Tag
  await page.goto("/training");
  await expect(unitRow(page, second).getByText("Als Nächstes")).toBeVisible();
});

test("Essens-Schnellzugriffe öffnen bei jedem Klick das richtige Fenster @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("shortcuts");
  await login(page, u.email, u.password);
  await onboard(page);

  for (let round = 0; round < 3; round++) {
    await nav(page, "Heute").click();
    await expect(page).toHaveURL(/\/today/);
    await page.getByRole("link", { name: "Barcode", exact: true }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("radio", { name: "Scannen" })).toHaveAttribute("aria-checked", "true");
    await sheet.getByRole("button", { name: "Schließen" }).click();
    await expect(sheet).toHaveCount(0);

    await nav(page, "Training").click();
    await expect(page).toHaveURL(/\/training/);
    await nav(page, "Heute").click();
    await page.getByRole("link", { name: "Eintragen", exact: true }).click();
    await expect(page.getByRole("dialog").getByLabel("Lebensmittel suchen")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Schließen" }).click();
    await nav(page, "Fortschritt").click();
    await expect(page).toHaveURL(/\/progress/);
  }

  // Seite danach normal bedienbar (kein unsichtbares Modal)
  await nav(page, "Ernährung").click();
  await expect(page).toHaveURL(/\/nutrition$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Ohne KI-Anbieter: Foto-Erfassung ausgeblendet, kein toter Knopf und kein „nicht verfügbar“-Hinweis
  await expect(page.getByText(/Essen fotografieren/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Essen fotografieren/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Zu Frühstück hinzufügen" }).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: /Ganze Mahlzeit fotografieren/ })).toHaveCount(0);
  // Die Mahlzeit ist sichtbar gewählt und änderbar.
  const meal = page.getByRole("dialog").getByRole("radiogroup", { name: "Mahlzeit" });
  await expect(meal.getByRole("radio", { name: "Frühstück" })).toHaveAttribute("aria-checked", "true");
  await meal.getByRole("radio", { name: "Abendessen" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Zu Abendessen hinzufügen" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Schließen" }).click();
  // Allgemeine Suche: Vorauswahl nach Uhrzeit, aber sichtbar.
  await page.getByRole("button", { name: "Lebensmittel suchen" }).click();
  await expect(page.getByRole("dialog").getByRole("radiogroup", { name: "Mahlzeit" }).getByRole("radio", { checked: true })).toHaveCount(1);
});
