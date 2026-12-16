import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { showExercise, startNextUnit } from "./workout-helpers";

async function completeFirstSet(page: Page) {
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(new RegExp(`^${name.replace(/[()]/g, "\\$&")}, Satz 1: (Gewicht|Unterstützung) in kg$`)).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();
  return name;
}

test("Supersatz, eigene Standardpause und Check-in @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("details");
  await login(page, u.email, u.password);
  await onboard(page);

  await startNextUnit(page);
  await expect(page).toHaveURL(/\/workout$/);

  // Übung 1 und 2 als Supersatz verbinden
  await page.getByRole("button", { name: /^Optionen für/ }).first().click();
  await page.getByRole("button", { name: "Mit nächster Übung als Supersatz" }).click();
  const card = page.locator("main section").first();
  await expect(card.getByText(/Supersatz A1/)).toBeVisible();

  // Nach Übung 1 keine Pause, Spotter wechselt selbst zur Partnerübung; nach Übung 2 (Ende der Runde) Pause
  const first = await completeFirstSet(page);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(card.getByText(/Supersatz A2/)).toBeVisible();
  await completeFirstSet(page);
  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByRole("button", { name: "Überspringen" }).click();

  // Eigene Standardpause und dauerhafte Notiz für Übung 1
  await page.getByRole("button", { name: `Optionen für ${first}` }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Standardpause").selectOption("180");
  await sheet.getByLabel("Dauerhafte Notiz").fill("Bank Stufe 3");
  await sheet.getByRole("button", { name: "Merken" }).click();
  await expect(sheet.getByText(/Gespeichert – gilt ab jetzt/)).toBeVisible();
  const { data: pref } = await admin().from("exercise_preferences").select("rest_seconds, note").eq("user_id", u.id).single();
  expect(pref).toEqual({ rest_seconds: 180, note: "Bank Stufe 3" });
  await page.keyboard.press("Escape");
  await expect(page.locator("main section").first().getByText("Bank Stufe 3")).toBeVisible();
  await expect(page.locator("main section").first().getByText(/Pause 3:00 \(eigene\)/)).toBeVisible();

  // Beenden und Check-in
  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect(page.getByText("Wie war das Training?")).toBeVisible();
  await page.getByRole("radio", { name: "Anstrengung 7" }).click();
  await page.getByRole("radio", { name: "gut", exact: true }).click();
  await page.getByLabel("Schmerzen oder Beschwerden (optional)").fill("Schulter leicht");
  await page.getByRole("button", { name: "Check-in speichern" }).click();
  await expect(page.getByText(/Anstrengung 7\/10/)).toBeVisible();
  const { data: s } = await admin().from("workout_sessions").select("checkin_effort, checkin_energy, checkin_discomfort").eq("user_id", u.id).single();
  expect(s).toEqual({ checkin_effort: 7, checkin_energy: 4, checkin_discomfort: "Schulter leicht" });
  const { data: groups } = await admin().from("workout_exercises").select("position, superset_group").eq("user_id", u.id).order("position");
  expect(groups![0].superset_group).toBeTruthy();
  expect(groups![0].superset_group).toBe(groups![1].superset_group);
});

test("Halteübung in Sekunden und unterstützte Klimmzüge @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("modes");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: "Freies Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  for (const [query, name] of [["Plank", "Unterarmstütz (Plank)"], ["Klimmzüge unterstützt", "Klimmzüge (unterstützt)"]]) {
    await page.getByRole("button", { name: "Übung hinzufügen" }).click();
    await page.getByRole("dialog").getByLabel("Übung suchen").fill(query);
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}`) }).first().click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  // Die zuletzt hinzugefügte Übung ist ausgewählt; über die Übungsleiste zurück zur ersten
  await showExercise(page, 1);

  // Halteübung: Sekunden statt Wiederholungen, Abhaken erst mit Dauer
  const plank = "Unterarmstütz (Plank)";
  const done = page.getByRole("button", { name: `${plank}, Satz 1 erledigt` });
  await expect(done).toBeDisabled();
  await expect(page.getByLabel(`${plank}, Satz 1: Wiederholungen`, { exact: true })).toHaveCount(0);
  await page.getByLabel(`${plank}, Satz 1: Dauer in Sekunden`).fill("45");
  await done.click();
  await page.getByRole("button", { name: "Überspringen" }).click();

  // Unterstützung: eigene Beschriftung, kein Volumen
  await showExercise(page, 2);
  const pull = "Klimmzüge (unterstützt)";
  await expect(page.getByText("kg = Unterstützung (Gegengewicht/Band): weniger ist schwerer.")).toBeVisible();
  await page.getByLabel(`${pull}, Satz 1: Unterstützung in kg`).fill("25");
  await page.getByLabel(`${pull}, Satz 1: Wiederholungen`, { exact: true }).fill("8");
  await page.getByRole("button", { name: `${pull}, Satz 1 erledigt` }).click();
  await page.getByRole("button", { name: "Überspringen" }).click();

  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect(page.getByText("45 s", { exact: true })).toBeVisible();
  await expect(page.getByText("−25 kg×8", { exact: true })).toBeVisible();

  const { data: sets } = await admin().from("workout_sets").select("duration_seconds, reps, weight_kg, completed_at").eq("user_id", u.id).not("completed_at", "is", null);
  expect(sets!.map((s) => [s.duration_seconds, s.reps, s.weight_kg === null ? null : Number(s.weight_kg)]).sort()).toEqual([[45, null, null], [null, 8, 25]].sort());
  const { data: records } = await admin().from("personal_records").select("id").eq("user_id", u.id);
  expect(records).toEqual([]);
});
