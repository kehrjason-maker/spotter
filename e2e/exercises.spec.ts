import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { fillAndCompleteFirstExercise } from "./workout-helpers";

test("Bibliothek: Filter, englisches Original und ähnliche Übungen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("lib");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/exercises");
  await expect(page.getByText(/^\d{3} Übungen$/)).toBeVisible();
  await page.getByText("Filter", { exact: true }).click();
  await page.getByRole("group", { name: "Art filtern" }).getByRole("checkbox", { name: "Mobilität & Dehnen" }).click();
  const count = Number((await page.getByText(/^\d+ Übungen$/).textContent())!.split(" ")[0]);
  expect(count).toBeGreaterThan(100);
  expect(count).toBeLessThan(200);

  await page.getByLabel("Übung suchen").fill("Frontkniebeuge");
  await page.getByRole("group", { name: "Art filtern" }).getByRole("checkbox", { name: "Mobilität & Dehnen" }).click();
  await page.getByRole("link", { name: /^Frontkniebeuge/ }).first().click();
  await expect(page.getByRole("heading", { name: "Frontkniebeuge" })).toBeVisible();
  await expect(page.getByText("Ausführung (englisches Original)")).toBeVisible();
  await expect(page.getByText("Quelle: Free Exercise DB (gemeinfrei, The Unlicense)")).toBeVisible();
  await expect(page.getByText("Ähnliche Übungen")).toBeVisible();
});

test("Eigene Übung im Training anlegen, erfassen, im Verlauf sehen, archivieren @mobile", async ({ page }) => {
  const u = await createConfirmedUser("custom");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: "Freies Training starten" }).click();
  await page.getByRole("button", { name: "Übung hinzufügen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Übung suchen").fill("Brustpresse Gym80 Studio");
  await dialog.getByRole("button", { name: "„Brustpresse Gym80 Studio“ als eigene Übung anlegen" }).click();
  await expect(dialog.getByLabel("Name")).toHaveValue("Brustpresse Gym80 Studio");
  await dialog.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(dialog.getByText("Bitte mindestens einen Zielmuskel wählen")).toBeVisible();
  await dialog.getByRole("group", { name: "Zielmuskeln" }).getByRole("checkbox", { name: "Brust" }).click();
  await dialog.getByRole("group", { name: "Ausstattung" }).getByRole("checkbox", { name: "Maschinen" }).click();
  await dialog.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(page.getByRole("heading", { name: /Brustpresse Gym80 Studio/ })).toBeVisible();

  await fillAndCompleteFirstExercise(page, "40", "12");
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  // Auswertung zeigt den Namen, nicht die interne ID
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect(page.getByText("Brustpresse Gym80 Studio").first()).toBeVisible();
  await expect(page.getByText(/custom_/)).toHaveCount(0);
  const { data: sessions } = await admin().from("workout_sessions").select("status").eq("user_id", u.id);
  expect(sessions).toEqual([expect.objectContaining({ status: "completed" })]);
  const { data: own } = await admin().from("exercises").select("id, name_de, equipment").eq("owner_id", u.id);
  expect(own).toEqual([expect.objectContaining({ name_de: "Brustpresse Gym80 Studio", equipment: ["machine"] })]);


  // In der Bibliothek auffindbar; Entfernen archiviert, weil die Übung im Verlauf vorkommt
  await page.goto("/training/exercises");
  await page.getByLabel("Übung suchen").fill("Gym80");
  await page.getByRole("link", { name: /Brustpresse Gym80 Studio/ }).click();
  await expect(page.getByText("Eigene Übung", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Entfernen" }).click();
  await page.getByRole("button", { name: "Wirklich entfernen" }).click();
  await expect(page.getByText(/Archiviert:/)).toBeVisible();
  const { data: archived } = await admin().from("exercises").select("archived_at").eq("owner_id", u.id).single();
  expect(archived?.archived_at).toBeTruthy();
});
