import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { unitRow } from "./workout-helpers";

/**
 * Trainingsstatus aus Jasons Live-Audit: Ein abgebrochenes Training darf nie als erledigt gelten,
 * „Heute“ und die Trainingsseite müssen dieselbe nächste Einheit anbieten.
 */

async function doOneSet(page: Page) {
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();
  await page.getByRole("button", { name: "Überspringen" }).click();
}

test("Abbruch zählt nicht als erledigt, Teiltraining wird gekennzeichnet, Heute und Training stimmen überein @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("status");
  await login(page, u.email, u.password);
  await onboard(page);
  const { error } = await admin().from("training_days").update({ weekday: null }).eq("user_id", u.id);
  expect(error).toBeNull();
  const { data: days } = await admin().from("training_days").select("name, position").eq("user_id", u.id).order("position");
  const first = days![0].name;
  const second = days![1].name;

  // 1. Training starten und nach einem Satz abbrechen
  await page.goto("/training");
  await expect(page.getByText(`0 von ${days!.length} Einheiten vollständig`)).toBeVisible();
  await page.getByRole("button", { name: `${first} starten` }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await doOneSet(page);
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Als abgebrochen speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}/, { timeout: 15000 });

  // Heute: kein „abgeschlossen“, Abbruch transparent, dieselbe Einheit steht weiter an
  await page.goto("/training");
  await expect(page.getByText("Training abgeschlossen")).toHaveCount(0);
  await expect(page.getByText(/wurde abgebrochen und zählt nicht als erledigt/)).toBeVisible();
  await expect(page.getByRole("button", { name: `${first} starten` })).toBeVisible();
  await expect(page.getByText(`0 von ${days!.length} Einheiten vollständig`)).toBeVisible();

  // Training: gleiche Empfehlung, genau ein Startbutton für diese Einheit
  await page.goto("/training");
  // Abgebrochen wird an der Einheit angezeigt (statt „Als Nächstes“), sie bleibt die nächste auf „Heute“
  await expect(unitRow(page, first).getByText("Abgebrochen", { exact: true })).toBeVisible();

  // 2. Erneut starten (Hauptaktion auf „Heute“), einen Satz machen und als Teiltraining speichern
  await page.goto("/training");
  await page.getByRole("button", { name: `${first} starten` }).click();
  await expect(page).toHaveURL(/\/workout$/);
  await doOneSet(page);
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });

  await page.goto("/training");
  // Hauptaktion oben (und zusätzlich an der Einheit in der Liste)
  await expect(page.getByText("Teilweise absolviert", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(`Als Nächstes: ${second}.`, { exact: false })).toBeVisible();
  await expect(page.getByText(/0 von \d+ Einheiten vollständig · 1 teilweise/)).toBeVisible();

  await page.goto("/training");
  await expect(unitRow(page, second).getByText("Als Nächstes")).toBeVisible();
});

test("Ohne aktiven Plan bietet Heute Erstellen und Importieren an @mobile", async ({ page }) => {
  const u = await createConfirmedUser("noplan");
  await login(page, u.email, u.password);
  await onboard(page);
  await admin().from("training_plans").update({ is_active: false }).eq("user_id", u.id);
  await page.goto("/training");
  await expect(page.getByRole("heading", { name: "Wie möchtest du starten?" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan erstellen lassen" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Plan importieren" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Eigenen Plan bauen" })).toBeVisible();
});
