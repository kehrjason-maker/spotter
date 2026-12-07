import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Eigenen Plan erstellen: Prüfung, Speichern, Aktivieren @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("builder");
  await login(page, u.email, u.password);
  await onboard(page);

  await page.goto("/training");
  await page.getByText("Weitere Optionen", { exact: false }).click();
  await page.getByRole("link", { name: "Eigenen Plan erstellen" }).click();
  await expect(page).toHaveURL(/\/training\/builder$/);
  await page.getByLabel("Name des Plans").fill("Mein Push-Pull");

  const pick = async (day: number, query: string, name: RegExp) => {
    await page.getByRole("button", { name: `Übung zu Tag ${day} hinzufügen` }).click();
    await page.getByRole("dialog").getByLabel("Übung suchen").fill(query);
    await page.getByRole("dialog").getByRole("button", { name }).first().click();
  };

  await page.getByLabel("Name von Tag 1").fill("Push");
  await pick(1, "Bankdrücken Langhantel", /^Bankdrücken \(Langhantel\)/);
  await page.getByLabel("Bankdrücken (Langhantel): Sätze").fill("4");
  await pick(1, "Schulterdrücken", /^Schulterdrücken/);
  await page.getByRole("button", { name: "Bankdrücken (Langhantel) mit nächster Übung als Supersatz" }).click();
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  await expect(page.getByText("Supersatz A2")).toBeVisible();

  await page.getByRole("button", { name: "Trainingstag hinzufügen" }).click();
  await page.getByLabel("Name von Tag 2").fill("Pull");
  await expect(page.getByText("Pull enthält keine Übungen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Plan speichern und aktivieren" })).toBeDisabled();

  await page.getByLabel("Wochentag von Tag 2").selectOption({ label: "Donnerstag" });
  await pick(2, "Latzug", /^Latziehen|^Latzug/);
  await expect(page.getByText("Pull enthält keine Übungen.")).toHaveCount(0);

  await page.getByRole("button", { name: "Plan speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=manual/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Mein Push-Pull" })).toBeVisible();
  await expect(page.getByText("Individuell", { exact: true })).toBeVisible();

  const db = admin();
  const { data: plans } = await db.from("training_plans").select("id, source, is_active").eq("user_id", u.id);
  expect(plans).toHaveLength(2);
  const active = plans!.find((p) => p.is_active)!;
  expect(active.source).toBe("manual");
  const { data: days } = await db.from("training_days").select("name, weekday, planned_exercises(exercise_id, sets)").eq("user_id", u.id).eq("kind", "custom").order("position");
  expect(days!.map((d) => [d.name, d.weekday])).toEqual([["Push", 0], ["Pull", 3]]);
  expect(days![0].planned_exercises).toContainEqual({ exercise_id: "barbell_bench_press", sets: 4 });
  const { data: groups } = await db.from("planned_exercises").select("superset_group, training_days!inner(name)").eq("user_id", u.id).eq("training_days.name", "Push").order("position");
  expect(groups).toHaveLength(2);
  expect(groups![0].superset_group).toBeTruthy();
  expect(groups![0].superset_group).toBe(groups![1].superset_group);

  // Aktiven Plan anpassen: Übernahme vorhandener Tage
  await page.getByRole("link", { name: "Plan anpassen", exact: true }).click();
  await expect(page).toHaveURL(/\/training\/builder\?from=active$/);
  await expect(page.getByLabel("Name von Tag 2")).toHaveValue("Pull");
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  await page.getByRole("button", { name: "Plan speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=manual/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Mein Push-Pull (angepasst)" })).toBeVisible();
  const { data: cont } = await db.from("training_days").select("continues_day_id").eq("user_id", u.id).eq("name", "Push").not("continues_day_id", "is", null);
  expect(cont).toHaveLength(1);
});
