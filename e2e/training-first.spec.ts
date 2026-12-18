import { expect, test } from "@playwright/test";
import { startNextUnit } from "./workout-helpers";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Satzerfassung: Gewicht wird übernommen, Top-Satz, letzte Leistung, Einheit wiederholen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("tfirst");
  await login(page, u.email, u.password);
  await onboard(page);
  // Unabhängig vom Wochentag: ohne feste Tage ist die erste Einheit (A, 3 Arbeitssätze) die Hauptaktion.
  await admin().from("training_days").update({ weekday: null }).eq("user_id", u.id);

  await startNextUnit(page);
  await expect(page).toHaveURL(/\/workout$/);
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");

  // Letzte Leistung steht direkt unter den Sätzen (auch auf dem Handy, ohne Scrollen in eine Spalte)
  await expect(card.getByRole("region", { name: "Letztes Training" })).toBeVisible();

  // Gewicht in Satz 1 → offene Folgesätze übernehmen es
  await card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("60");
  await expect(card.getByLabel(`${name}, Satz 2: Gewicht in kg`, { exact: true })).toHaveValue("60");
  await expect(card.getByLabel(`${name}, Satz 3: Gewicht in kg`, { exact: true })).toHaveValue("60");

  // Satztyp über das Auswahlmenü: Satz 1 als Top-Satz
  await card.getByRole("button", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}, Satz 1: Satztyp Arbeitssatz`) }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Top-Satz:/ }).click();
  await expect(card.getByRole("button", { name: /Satz 1 \(Top-Satz\): Satztyp Top-Satz/ })).toBeVisible();

  // Tippfehler-Hinweis erscheint erst mit Vergleichswert; hier: alle Sätze erledigen
  for (let i = 1; i <= 3; i++) {
    const label = i === 1 ? `${name}, Satz 1 (Top-Satz)` : `${name}, Satz ${i}`;
    await card.getByLabel(`${label}: Wiederholungen`, { exact: true }).fill("8");
    await card.getByRole("button", { name: `${label} erledigt` }).click();
  }
  await expect(card.getByText("3/3 erledigt", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/.+done=1/, { timeout: 20000 });

  // Satztyp wurde gespeichert
  const { data: sets } = await admin().from("workout_sets").select("set_type").eq("user_id", u.id).eq("set_type", "top");
  expect(sets?.length).toBe(1);

  // Einheit wiederholen startet ein spontanes Training mit denselben Übungen, Top-Satz-Struktur bleibt
  await page.getByRole("button", { name: "Diese Einheit wiederholen" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  const again = page.locator("main section").first();
  await expect(again.getByRole("heading", { level: 2 })).toContainText(name);
  await expect(again.getByRole("button", { name: /Satz 1 \(Top-Satz\): Satztyp/ })).toBeVisible();
  await expect(again.getByRole("region", { name: "Letztes Training" }).getByText("60 kg × 8").first()).toBeVisible();
});

test("Ziele und Beta-Feedback @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("goals");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Noch keine Kraftdaten" })).toBeVisible();
  await page.getByRole("button", { name: "Ziel hinzufügen", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Art des Ziels").selectOption("weekly_sessions");
  await sheet.getByLabel("Zielwert in pro Woche").fill("4");
  await sheet.getByRole("button", { name: "Ziel speichern" }).click();
  await expect(page.getByText("4 Trainings pro Woche")).toBeVisible();
  const { data: goals } = await admin().from("training_goals").select("kind, target_value").eq("user_id", u.id);
  expect(goals).toEqual([{ kind: "weekly_sessions", target_value: 4 }]);

  await page.goto("/profile");
  await page.getByRole("link", { name: /Feedback geben/ }).click();
  await page.getByRole("radio", { name: "Fehlende Übung melden" }).click();
  await page.getByLabel("Kurze Beschreibung").fill("Pendulum Squat fehlt im Studio XY");
  await page.getByRole("button", { name: "Feedback senden" }).click();
  await expect(page.getByText("Danke, dein Feedback ist angekommen.")).toBeVisible();
  const { data: fb } = await admin().from("beta_feedback").select("category, message").eq("user_id", u.id);
  expect(fb).toEqual([{ category: "missing_exercise", message: "Pendulum Squat fehlt im Studio XY" }]);
});
