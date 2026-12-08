import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { fillAndCompleteFirstExercise } from "./workout-helpers";

/**
 * Gespeicherte Pläne aus Jasons Audit: unterscheidbar, Vorschau vor dem Aktivieren,
 * Speichern getrennt vom Aktivieren, Duplizieren, Umbenennen, Archivieren,
 * Planwechsel während eines laufenden Trainings ohne Datenverlust.
 */
test("Meine Pläne: unterscheiden, duplizieren, umbenennen, aktivieren, archivieren @mobile @desktop", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("library");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const { data: original } = await db.from("training_plans").select("id, name").eq("user_id", u.id).single();
  // Generierte Pläne heißen nach ihrer Struktur, nicht „Mein Trainingsplan“
  expect(original!.name).toMatch(/ · \d Tage?$/);

  // Duplizieren über das Kontextmenü: Kopie ist gespeichert, nicht aktiv
  await page.goto(`/training/plans/${original!.id}`);
  await expect(page.getByText("Aktiver Plan").first()).toBeVisible();
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).click();
  await page.getByRole("menuitem", { name: "Duplizieren" }).click();
  await expect(page).toHaveURL(/\/training\/plans\/[0-9a-f-]{36}\?copied=1/, { timeout: 15000 });
  await expect(page.getByText("Gespeichert, nicht aktiv")).toBeVisible();
  const copyId = page.url().match(/plans\/([0-9a-f-]{36})/)![1];
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${original!.name} (Kopie)`);

  // Umbenennen auf denselben Namen: Liste unterscheidet trotzdem über Datum/Uhrzeit
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).click();
  await page.getByRole("menuitem", { name: "Umbenennen" }).click();
  await page.getByRole("dialog").getByLabel("Name").fill(original!.name);
  await page.getByRole("dialog").getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(original!.name);
  await page.goto("/training/plans");
  await expect(page.getByText(/^vom \d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} Uhr$/)).toHaveCount(2);
  await expect(page.getByText(/Tage\/Woche/).first()).toBeVisible();

  // Vorschau zeigt Tage und Übungen; Aktivieren erklärt den Wechsel
  await page.goto(`/training/plans/${copyId}`);
  await expect(page.getByRole("region", { name: "Trainingstage" }).getByText(/\d+ × \d+/).first()).toBeVisible();
  await page.getByRole("button", { name: "Diesen Plan aktivieren" }).click();
  const sheet = page.getByRole("dialog", { name: "Plan wechseln" });
  await expect(sheet.getByText("Aktuell")).toBeVisible();
  await expect(sheet.getByText(/Abgeschlossene Trainings, Rekorde und Verläufe bleiben unverändert/)).toBeVisible();
  await sheet.getByRole("button", { name: "Plan aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=activated/, { timeout: 15000 });
  const { data: plans } = await db.from("training_plans").select("id, is_active").eq("user_id", u.id);
  expect(plans!.find((p) => p.is_active)!.id).toBe(copyId);

  // Den alten Plan archivieren (nicht löschen) und wiederherstellen
  await page.goto(`/training/plans/${original!.id}`);
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).click();
  await page.getByRole("menuitem", { name: "Archivieren" }).click();
  await expect(page.getByText("Archiviert", { exact: true })).toBeVisible();
  const { data: arch } = await db.from("training_plans").select("archived_at").eq("id", original!.id).single();
  expect(arch!.archived_at).not.toBeNull();
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).click();
  await page.getByRole("menuitem", { name: "Wiederherstellen" }).click();
  await expect(page.getByText("Gespeichert, nicht aktiv")).toBeVisible();
});

test("Neuen Plan nur speichern, ohne den aktiven zu wechseln @mobile", async ({ page }) => {
  const u = await createConfirmedUser("saveonly");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/builder");
  await page.getByLabel("Name des Plans").fill("Nur gespeichert");
  await page.getByRole("button", { name: "Übung zu Tag 1 hinzufügen" }).click();
  await page.getByRole("dialog").getByLabel("Übung suchen").fill("Kniebeuge");
  await page.getByRole("dialog").getByRole("button", { name: /Kniebeuge/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "1 Übung hinzufügen" }).click();
  await page.getByRole("button", { name: "Nur speichern" }).click();
  await expect(page).toHaveURL(/\/training\/plans\/[0-9a-f-]{36}\?saved=1/, { timeout: 15000 });
  await expect(page.getByText("Dein aktiver Plan ist unverändert")).toBeVisible();
  const { data } = await admin().from("training_plans").select("name, is_active").eq("user_id", u.id).order("created_at");
  expect(data).toHaveLength(2);
  expect(data![0].is_active).toBe(true);
  expect(data![1]).toEqual({ name: "Nur gespeichert", is_active: false });
});

test("Planwechsel während eines laufenden Trainings: Training bleibt intakt und wird gespeichert @mobile", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("switchrun");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const { data: original } = await db.from("training_plans").select("id").eq("user_id", u.id).single();

  await page.goto("/training");
  await page.getByRole("button", { name: /(starten|nachholen|vorziehen)$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);
  const dayName = await page.getByRole("heading", { level: 1 }).innerText();
  await fillAndCompleteFirstExercise(page, "50", "8");
  await page.getByRole("button", { name: "Überspringen" }).click();

  // Kopie anlegen und aktivieren, während das Training läuft
  await page.goto(`/training/plans/${original!.id}`);
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).click();
  await page.getByRole("menuitem", { name: "Duplizieren" }).click();
  await expect(page).toHaveURL(/copied=1/, { timeout: 15000 });
  await page.getByRole("button", { name: "Diesen Plan aktivieren" }).click();
  await page.getByRole("dialog", { name: "Plan wechseln" }).getByRole("button", { name: "Plan aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=activated/, { timeout: 15000 });

  // Laufendes Training fortsetzen und speichern
  await page.goto("/workout");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(dayName);
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  const { data: sessions } = await db.from("workout_sessions").select("status, finalized_at, plan_version_id").eq("user_id", u.id);
  expect(sessions).toHaveLength(1);
  expect(sessions![0].finalized_at).not.toBeNull();
  const { data: sets } = await db.from("workout_sets").select("weight_kg").eq("user_id", u.id).is("deleted_at", null).not("completed_at", "is", null);
  expect(sets!.length).toBeGreaterThan(0);
  const { data: v } = await db.from("training_plan_versions").select("plan_id").eq("id", sessions![0].plan_version_id).single();
  expect(v!.plan_id).toBe(original!.id);
});
