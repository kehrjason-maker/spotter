import { openUnit } from "./workout-helpers";
import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { addManual, saveSelection } from "./nutrition-helpers";

test("Training pausieren: Uhr steht, Pausenzeit wird gespeichert und nicht als Dauer gezählt @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("pause");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: "Freies Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  // Pausieren steckt im Einstellungsmenü des Trainings
  await page.getByRole("button", { name: "Trainingseinstellungen" }).click();
  await page.getByRole("dialog", { name: "Training" }).getByRole("button", { name: "Training pausieren" }).click();
  const overlay = page.getByRole("dialog", { name: "Training pausiert" });
  await expect(overlay).toBeVisible();
  // Uhr bleibt stehen
  const frozen = await overlay.locator(".tabular").first().innerText();
  await page.waitForTimeout(2200);
  await expect(overlay.locator(".tabular").first()).toHaveText(frozen);

  // Übersteht einen Reload (lokal gespeichert)
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Training pausiert" })).toBeVisible();
  await page.getByRole("button", { name: "Fortsetzen" }).click();
  await expect(page.getByRole("dialog", { name: "Training pausiert" })).toHaveCount(0);

  await expect
    .poll(async () => (await admin().from("workout_sessions").select("paused_seconds, paused_at").eq("user_id", u.id).maybeSingle()).data, { timeout: 15000 })
    .toMatchObject({ paused_at: null });
  const { data } = await admin().from("workout_sessions").select("paused_seconds").eq("user_id", u.id).single();
  expect(data!.paused_seconds).toBeGreaterThanOrEqual(2);
});

test("Trainingstag diese Woche überspringen und zurücksetzen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("skip");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  const view = await openUnit(page, 0);
  await view.getByRole("button", { name: "Verschieben oder überspringen" }).click();
  const sheet = page.getByRole("dialog", { name: /– diese Woche$/ });
  await expect(sheet.getByText(/Dein Plan bleibt unverändert/)).toBeVisible();
  await sheet.getByRole("button", { name: "Diese Woche überspringen" }).click();
  await expect(sheet).toHaveCount(0);
  // Übersprungen: in der Tagesansicht ohne Start-Knopf, in der Übersicht als Markierung
  await expect(view.getByText("Übersprungen", { exact: true })).toBeVisible();
  await expect(view.getByRole("button", { name: "Training starten" })).toHaveCount(0);
  await view.getByRole("button", { name: "Zurück zur Übersicht" }).click();
  await expect(view).toHaveCount(0);
  await expect(page.locator("#units-list > li > a").filter({ visible: true }).getByText("Übersprungen", { exact: true })).toBeVisible();
  await expect(page.getByText("diese Woche übersprungen", { exact: false }).filter({ visible: true }).first()).toBeVisible();
  const { data: rows } = await admin().from("training_day_overrides").select("action").eq("user_id", u.id);
  expect(rows).toEqual([{ action: "skip" }]);

  const again = await openUnit(page, 0);
  await again.getByRole("button", { name: "Anpassung ändern" }).click();
  await page.getByRole("dialog", { name: /– diese Woche$/ }).getByRole("button", { name: /^Wie geplant/ }).click();
  await expect(page.getByText(/übersprungen/)).toHaveCount(0);
  const { data: after } = await admin().from("training_day_overrides").select("id").eq("user_id", u.id);
  expect(after).toEqual([]);
});

test("Mahlzeit speichern, wieder eintragen und Rezept portionsweise eintragen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("meals");
  await login(page, u.email, u.password);
  await onboard(page);
  const logs = async () => (await admin().from("food_logs").select("name_snapshot, meal_slot, kcal").eq("user_id", u.id).is("deleted_at", null)).data ?? [];

  await page.goto("/nutrition");
  await addManual(page, "Frühstück", { name: "Porridge", kcal: "400" });
  await expect.poll(async () => (await logs()).length, { timeout: 15000 }).toBe(1);

  await page.getByRole("link", { name: "Frühstück öffnen" }).click();
  await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
  await page.getByRole("button", { name: "Alle auswählen" }).click();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  let sheet = page.getByRole("dialog", { name: "Als Mahlzeit speichern" });
  await sheet.getByLabel("Name").fill("Mein Frühstück");
  await sheet.getByRole("button", { name: "Mahlzeit speichern" }).click();
  await expect(page.getByText(/„Mein Frühstück“ gespeichert/)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Zu Mittagessen hinzufügen" }).click();
  await page.getByRole("tab", { name: "Mahlzeiten" }).click();
  await page.getByRole("button", { name: "Mein Frühstück eintragen" }).click();
  await saveSelection(page);
  await expect.poll(async () => (await logs()).filter((l) => l.meal_slot === "lunch").map((l) => l.name_snapshot), { timeout: 15000 }).toEqual(["Porridge"]);

  // Rezept anlegen: 2 Portionen, eine Zutat mit 1000 kcal
  await page.goto("/nutrition/recipes");
  await page.getByRole("button", { name: "Neues Rezept" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Chili");
  await page.getByLabel("Portionen").fill("2");
  await page.getByRole("button", { name: "Zutat" }).click();
  sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "Manuell" }).click();
  await sheet.getByLabel("Bezeichnung").fill("Chili-Topf");
  await sheet.getByLabel("Kalorien (kcal)").fill("1000");
  await sheet.getByRole("button", { name: "Eintragen" }).click();
  await expect(page.getByText("Chili-Topf")).toBeVisible();
  await expect(page.getByText("Je Portion")).toBeVisible();
  await page.getByRole("button", { name: "Rezept speichern" }).click();
  await expect(page.getByText("„Chili“ gespeichert.")).toBeVisible();
  await expect(page.getByText(/500 kcal je Portion/)).toBeVisible();

  await page.goto("/nutrition");
  await page.getByRole("link", { name: "Zu Abendessen hinzufügen" }).click();
  await page.getByRole("tab", { name: "Mahlzeiten" }).click();
  await page.getByRole("button", { name: /^Chili/ }).click();
  await page.getByLabel("Portionen").fill("1,5");
  await page.getByRole("button", { name: "Hinzufügen" }).click();
  await saveSelection(page);
  await expect.poll(async () => (await logs()).find((l) => l.meal_slot === "dinner"), { timeout: 15000 }).toMatchObject({ name_snapshot: "Chili", kcal: 750 });
  // Diarys ohne Rezept bleiben unverändert (Snapshot), auch wenn das Rezept gelöscht wird
  await page.goto("/nutrition/recipes");
  await page.getByRole("button", { name: "Chili löschen" }).click();
  await page.getByRole("button", { name: "Löschen", exact: true }).click();
  await expect(page.getByText(/Noch keine Rezepte/)).toBeVisible();
  expect((await logs()).find((l) => l.meal_slot === "dinner")).toMatchObject({ kcal: 750 });
});
