import { expect, test, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

async function completeFirstSet(page: Page, index: number) {
  const card = page.locator("main section").nth(index);
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true }).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();
  return name;
}

test("Supersatz, eigene Standardpause und Check-in @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("details");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: /starten$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);

  // Übung 1 und 2 als Supersatz verbinden
  await page.getByRole("button", { name: /^Optionen für/ }).first().click();
  await page.getByRole("button", { name: "Mit nächster Übung als Supersatz" }).click();
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  await expect(page.getByText("Supersatz A2")).toBeVisible();

  // Nach Übung 1 keine Pause, nach Übung 2 (Ende der Runde) Pause
  await page.locator("main section").first().scrollIntoViewIfNeeded();
  const first = await completeFirstSet(page, 0);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await completeFirstSet(page, 1);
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
