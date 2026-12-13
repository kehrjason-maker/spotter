import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

test("Eigenen Plan erstellen: Prüfung, Speichern, Aktivieren @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("builder");
  await login(page, u.email, u.password);
  await onboard(page);

  // Training → Meine Pläne → Selbst erstellen
  await page.goto("/training");
  await page.getByRole("link", { name: /^Meine Pläne/ }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name: "Selbst erstellen" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/training\/builder$/);
  await page.getByLabel("Name des Plans").fill("Mein Push-Pull");

  const pick = async (day: number, query: string, name: RegExp) => {
    await page.getByRole("button", { name: `Übung zu Tag ${day} hinzufügen` }).click();
    await page.getByRole("dialog").getByLabel("Übung suchen").fill(query);
    await page.getByRole("dialog").getByRole("button", { name }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "1 Übung hinzufügen" }).click();
  };

  await page.getByLabel("Name von Tag 1").fill("Push");
  await pick(1, "Bankdrücken Langhantel", /^Bankdrücken \(Langhantel\)/);
  await page.getByLabel("Bankdrücken (Langhantel): Sätze", { exact: true }).fill("4");
  await pick(1, "Schulterdrücken", /^Schulterdrücken/);
  // Erweiterte Einstellungen (Supersatz, RIR, Pause …) erst nach dem Aufklappen
  await expect(page.getByRole("button", { name: "Bankdrücken (Langhantel) mit nächster Übung als Supersatz" })).toHaveCount(0);
  await page.getByRole("button", { name: "Details zu Bankdrücken (Langhantel)" }).click();
  await page.getByRole("button", { name: "Bankdrücken (Langhantel) mit nächster Übung als Supersatz" }).click();
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  await expect(page.getByText("Supersatz A2")).toBeVisible();

  await page.getByRole("button", { name: "Trainingstag hinzufügen" }).click();
  await page.getByLabel("Name von Tag 2").fill("Pull");
  await expect(page.getByText("Pull enthält keine Übungen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Speichern und aktivieren" })).toBeDisabled();

  await page.getByLabel("Wochentag von Tag 2").selectOption({ label: "Donnerstag" });
  await pick(2, "Latzug", /^Latziehen|^Latzug/);
  await expect(page.getByText("Pull enthält keine Übungen.")).toHaveCount(0);

  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=manual/, { timeout: 15000 });
  await expect(page.locator("#units").filter({ visible: true })).toHaveText("Mein Push-Pull");
  // Plan-Details (Tage) liegen im aufklappbaren Bereich „Mein Plan“
  await page.locator("#active-plan").filter({ visible: true }).click();
  await expect(page.getByText("Push · Pull", { exact: true }).filter({ visible: true })).toBeVisible();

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

  // Aktiven Plan bearbeiten: derselbe Plan bekommt im Hintergrund eine neue Version, Name bleibt
  await page.getByRole("link", { name: "Plan bearbeiten", exact: true }).click();
  await expect(page).toHaveURL(/\/training\/builder\?plan=[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Plan bearbeiten" })).toBeVisible();
  await expect(page.getByLabel("Name von Tag 2")).toHaveValue("Pull");
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  // Schnelle Änderung ohne Menüs: ein Satz mehr per Plus
  await page.getByRole("button", { name: "Bankdrücken (Langhantel): ein Satz mehr" }).click();
  await expect(page.getByLabel("Bankdrücken (Langhantel): Sätze", { exact: true })).toHaveValue("5");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page).toHaveURL(/\/training\?updated=version/, { timeout: 15000 });
  await expect(page.locator("#units").filter({ visible: true })).toHaveText("Mein Push-Pull");
  await expect(page.getByText(/\(angepasst\)/)).toHaveCount(0);
  const { data: after } = await db.from("training_plans").select("id, name, is_active, current_version").eq("user_id", u.id);
  expect(after).toHaveLength(2);
  expect(after!.find((p) => p.is_active)).toMatchObject({ id: active.id, name: "Mein Push-Pull", current_version: 2 });
  const { data: cont } = await db.from("training_days").select("continues_day_id").eq("user_id", u.id).eq("name", "Push").not("continues_day_id", "is", null);
  expect(cont).toHaveLength(1);
  const { data: bench } = await db
    .from("planned_exercises")
    .select("sets, training_days!inner(continues_day_id)")
    .eq("user_id", u.id)
    .eq("exercise_id", "barbell_bench_press")
    .not("training_days.continues_day_id", "is", null)
    .single();
  expect(bench!.sets).toBe(5);
});

test("Editor: mehrere Übungen auf einmal hinzufügen, Übung ersetzen @mobile", async ({ page }) => {
  const u = await createConfirmedUser("builder-multi");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/builder");
  await page.getByRole("button", { name: "Übung zu Tag 1 hinzufügen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Übung suchen").fill("Bankdrücken Langhantel");
  await dialog.getByRole("button", { name: /^Bankdrücken \(Langhantel\)/ }).first().click();
  await dialog.getByLabel("Übung suchen").fill("Rudern Langhantel");
  await dialog.getByRole("button", { name: /^Rudern/ }).first().click();
  await dialog.getByRole("button", { name: "2 Übungen hinzufügen" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Bankdrücken (Langhantel)", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/^Rudern.*: Sätze$/)).toHaveValue("3");

  await page.getByRole("button", { name: "Details zu Bankdrücken (Langhantel)" }).click();
  await page.getByRole("button", { name: "Ersetzen" }).click();
  await page.getByRole("dialog").getByLabel("Übung suchen").fill("Kurzhantel-Bankdrücken");
  await page.getByRole("dialog").getByRole("button", { name: /^Kurzhantel-Bankdrücken/ }).first().click();
  await expect(page.getByText("Bankdrücken (Langhantel)", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Kurzhantel-Bankdrücken/).first()).toBeVisible();
});
