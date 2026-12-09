import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Änderungen aus dem Training in den Plan übernehmen @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("adopt");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByRole("button", { name: /(starten|nachholen|vorziehen)$/ }).first().click();
  await expect(page).toHaveURL(/\/workout$/);

  // Erste Übung: einen Satz mehr, mit der zweiten als Supersatz verbinden, einen Satz erledigen
  const card = page.locator("main section").first();
  const name = (await card.getByRole("heading", { level: 2 }).innerText()).replace(/^\d+\.\s*/, "");
  await card.getByRole("button", { name: "Satz", exact: true }).click();
  await page.getByRole("button", { name: `Optionen für ${name}` }).click();
  await page.getByRole("button", { name: "Mit nächster Übung als Supersatz" }).click();
  await card.getByLabel(new RegExp(`^${name.replace(/[()]/g, "\\$&")}, Satz 1: (Gewicht|Unterstützung) in kg$`)).fill("40");
  await card.getByLabel(`${name}, Satz 1: Wiederholungen`, { exact: true }).fill("10");
  await card.getByRole("button", { name: `${name}, Satz 1 erledigt` }).click();

  await page.getByRole("button", { name: "Beenden", exact: true }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });

  const sessionId = page.url().match(/history\/([0-9a-f-]{36})/)![1];
  const db = admin();
  // Genau der trainierte Tag: dieselbe Übung kann an mehreren Tagen mit anderer Satzzahl stehen.
  const dayId = (await db.from("workout_sessions").select("training_day_id").eq("id", sessionId).single()).data!.training_day_id;
  const exerciseId = (await db.from("workout_exercises").select("exercise_id").eq("user_id", u.id).eq("position", 1).single()).data!.exercise_id;
  const { data: before } = await db.from("planned_exercises").select("sets, position, training_day_id").eq("user_id", u.id).eq("training_day_id", dayId).eq("exercise_id", exerciseId).limit(1).single();

  await expect(page.getByText("Abweichungen vom Plan")).toBeVisible();
  await page.getByRole("button", { name: "In den Plan übernehmen …" }).click();
  const setsChange = page.getByRole("checkbox", { name: new RegExp(`${before!.sets} → ${before!.sets + 1} Sätze`) });
  const superset = page.getByRole("checkbox", { name: /^Supersätze wie im Training/ });
  await expect(setsChange).toBeChecked();
  await superset.uncheck();
  await page.getByRole("button", { name: /^\d+ übernehmen$/ }).click();
  await expect(page.getByText("Dein Plan wurde aktualisiert.")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Abweichungen vom Plan")).toHaveCount(0);

  const { data: plan } = await db.from("training_plans").select("id, current_version").eq("user_id", u.id).eq("is_active", true).single();
  expect(plan!.current_version).toBe(2);
  const { data: v2 } = await db
    .from("training_plan_versions")
    .select("change_note, training_days(continues_day_id, planned_exercises(position, sets, superset_group))")
    .eq("plan_id", plan!.id)
    .eq("version", 2)
    .single();
  expect(v2!.change_note).toContain("Aus Training übernommen");
  const day = (v2!.training_days as { continues_day_id: string; planned_exercises: { position: number; sets: number; superset_group: string | null }[] }[]).find(
    (d) => d.continues_day_id === before!.training_day_id,
  )!;
  const first = day.planned_exercises.find((e) => e.position === 0)!;
  expect(first.sets).toBe(before!.sets + 1);
  expect(first.superset_group).toBeNull();

  // Die Woche zählt das Training weiter für den fortgeführten Tag
  await page.goto("/training");
  await expect(page.locator("#units-list summary").getByText(/absolviert/).first()).toBeVisible();
  expect(sessionId).toBeTruthy();
});
