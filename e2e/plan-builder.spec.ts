import { expect, test, type Locator, type Page } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { openDay, unitRow } from "./workout-helpers";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Öffnet im Editor die Werte einer Übung über den Sätze-Chip. */
async function editExercise(page: Page, label: string) {
  await page.getByRole("button", { name: new RegExp(`^${escape(label)}: \\d+ Sätze ändern$`) }).click();
}

test("Eigenen Plan erstellen: Prüfung, Speichern, Aktivieren @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("builder");
  await login(page, u.email, u.password);
  await onboard(page);

  // Training → Meine Pläne → Selbst erstellen
  await page.goto("/training");
  await page.getByRole("link", { name: /^Meine Pläne/ }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name: "Selbst erstellen" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/training\/builder$/);
  await expect(page.getByRole("heading", { name: "Neuer Plan" })).toBeVisible();
  await page.getByLabel("Name des Plans").fill("Mein Push-Pull");

  const pick = async (day: number, query: string, name: RegExp) => {
    await page.getByRole("button", { name: `Übung zu Tag ${day} hinzufügen` }).click();
    await page.getByRole("dialog").getByLabel("Übung suchen").fill(query);
    await page.getByRole("dialog").getByRole("button", { name }).first().click();
    await page.getByRole("dialog").getByRole("button", { name: "1 Übung hinzufügen" }).click();
  };

  await page.getByLabel("Name von Tag 1").fill("Push");
  await pick(1, "Bankdrücken Langhantel", /^Bankdrücken \(Langhantel\)/);
  await pick(1, "Schulterdrücken", /^Schulterdrücken/);
  // Werte stehen als antippbare Chips an der Übung; der Editor öffnet erst beim Antippen
  await expect(page.getByLabel("Bankdrücken (Langhantel): Sätze", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bankdrücken (Langhantel) mit nächster Übung als Supersatz" })).toHaveCount(0);
  await editExercise(page, "Bankdrücken (Langhantel)");
  await page.getByLabel("Bankdrücken (Langhantel): Sätze", { exact: true }).fill("4");
  await expect(page.getByRole("button", { name: "Bankdrücken (Langhantel): 4 Sätze ändern" })).toBeVisible();
  await page.getByRole("button", { name: "Bankdrücken (Langhantel) mit nächster Übung als Supersatz" }).click();
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  await expect(page.getByText("Supersatz A2")).toBeVisible();

  // Neuer Tag wird direkt ausgewählt; Fehler stehen beim betroffenen Tag und sperren das Speichern
  await page.getByRole("button", { name: "Trainingstag hinzufügen" }).click();
  await expect(page.getByRole("tab", { name: /^Tag 2:/ })).toHaveAttribute("aria-selected", "true");
  await page.getByLabel("Name von Tag 2").fill("Pull");
  await expect(page.getByText("Pull enthält keine Übungen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Speichern und aktivieren" })).toBeDisabled();

  await page.getByLabel("Wochentag von Tag 2").selectOption({ label: "Donnerstag" });
  await pick(2, "Latzug", /^Latziehen|^Latzug/);
  await expect(page.getByText("Pull enthält keine Übungen.")).toHaveCount(0);

  // Wechsel zwischen den Tagen verliert nichts
  await page.getByRole("tab", { name: "Tag 1: Push" }).click();
  await expect(page.getByRole("button", { name: "Bankdrücken (Langhantel): 4 Sätze ändern" })).toBeVisible();
  await page.getByRole("tab", { name: "Tag 2: Pull" }).click();

  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/training\?updated=manual/, { timeout: 15000 });
  await expect(page.locator("#units").filter({ visible: true })).toHaveText("Mein Push-Pull");
  await expect(unitRow(page, "Push")).toBeVisible();
  await expect(unitRow(page, "Pull")).toBeVisible();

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

  // Aus der Tagesansicht direkt den Tag im Plan bearbeiten: derselbe Plan bekommt eine neue Version, Name bleibt
  const view = await openDay(page, "Pull");
  await view.getByRole("button", { name: "Weitere Aktionen für Pull" }).click();
  await page.getByRole("menuitem", { name: "Tag im Plan bearbeiten" }).click();
  await expect(page).toHaveURL(/\/training\/builder\?plan=[0-9a-f-]{36}&day=1$/);
  await expect(page.getByRole("heading", { name: "Plan bearbeiten" })).toBeVisible();
  await expect(page.getByLabel("Name von Tag 2")).toHaveValue("Pull");
  await expect(page.getByRole("button", { name: "Keine Änderungen" })).toBeDisabled();
  await page.getByRole("tab", { name: "Tag 1: Push" }).click();
  await expect(page.getByText("Supersatz A1")).toBeVisible();
  // Schnelle Änderung: Chip antippen, ein Satz mehr per Plus
  await editExercise(page, "Bankdrücken (Langhantel)");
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
  await expect(page.getByRole("button", { name: /^Rudern.*: 3 Sätze ändern$/ })).toBeVisible();

  await page.getByRole("button", { name: "Details zu Bankdrücken (Langhantel)" }).click();
  await page.getByRole("button", { name: "Ersetzen" }).click();
  await page.getByRole("dialog").getByLabel("Übung suchen").fill("Kurzhantel-Bankdrücken");
  await page.getByRole("dialog").getByRole("button", { name: /^Kurzhantel-Bankdrücken/ }).first().click();
  await expect(page.getByText("Bankdrücken (Langhantel)", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Kurzhantel-Bankdrücken/).first()).toBeVisible();
});

/** Zieht ein Element mit der Maus (Griff sofort, sonst nach Haltezeit) um `dx`/`dy` Pixel. */
async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number, hold = 0) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  if (hold) await page.waitForTimeout(hold);
  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x + (dx * i) / steps, from.y + (dy * i) / steps);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
}

const center = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Position eines sichtbaren Elements (wartet, bis es da ist und sich nicht mehr bewegt). */
async function boxOf(l: Locator) {
  await l.waitFor();
  await expect.poll(async () => JSON.stringify(await l.boundingBox()), { intervals: [50, 50, 100] }).toBe(JSON.stringify(await l.boundingBox()));
  const b = await l.boundingBox();
  if (!b) throw new Error("Element nicht sichtbar");
  return b;
}

test("Editor: Übungen und Tage per Drag-and-drop umsortieren, Mehrfachauswahl, Abbrechen verwirft @mobile", async ({ page }) => {
  const u = await createConfirmedUser("builder-dnd");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const { data: plan } = await db.from("training_plans").select("id, current_version").eq("user_id", u.id).eq("is_active", true).single();
  await page.goto(`/training/builder?plan=${plan!.id}`);
  const cards = page.locator("ol > li[data-sortable]");
  const names = async () => cards.locator("p.truncate.font-medium").allTextContents();
  const before = await names();
  expect(before.length).toBeGreaterThan(2);

  // Abbrechen mit Änderungen fragt nach und verwirft dann
  await editExercise(page, before[0]);
  await page.getByRole("button", { name: `${before[0]}: ein Satz mehr` }).click();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("dialog", { name: "Änderungen verwerfen?" }).getByRole("button", { name: "Verwerfen" }).click();
  await expect(page).toHaveURL(new RegExp(`/training/plans/${plan!.id}$`));
  await page.goto(`/training/builder?plan=${plan!.id}`);
  await expect(page.getByText("Dein letzter Entwurf wurde wiederhergestellt.")).toHaveCount(0);
  expect(await names()).toEqual(before);

  // Seite ist bedienbar (hydriert): Details auf- und wieder zuklappen
  await page.getByRole("button", { name: `Details zu ${before[0]}`, exact: true }).click();
  await page.getByRole("button", { name: `Details zu ${before[0]} schließen` }).click();
  await expect(page.getByRole("button", { name: `Details zu ${before[0]}`, exact: true })).toBeVisible();

  // Erste Übung am Griff hinter die zweite ziehen (beide Karten im sichtbaren Bereich, auch auf kleinen Handys)
  await cards.nth(0).evaluate((el) => el.scrollIntoView({ block: "center" }));
  const firstBox = await boxOf(cards.nth(0));
  const secondBox = await boxOf(cards.nth(1));
  const handle = await boxOf(cards.nth(0).locator("[data-drag-handle]"));
  await drag(page, center(handle), 0, secondBox.y + secondBox.height - (firstBox.y + firstBox.height) + 4);
  await expect.poll(names).toEqual([before[1], before[0], ...before.slice(2)]);

  // Tag 1 per langem Drücken hinter Tag 2 ziehen; der gewählte Tag bleibt gewählt
  await page.evaluate(() => window.scrollTo(0, 0));
  const tabs = page.getByRole("tab");
  const tabNames = await tabs.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")!.replace(/^Tag \d+: /, "")));
  const t1 = await boxOf(tabs.nth(0));
  const t2 = await boxOf(tabs.nth(1));
  await drag(page, center(t1), t2.x + t2.width - (t1.x + t1.width) + 4, 0, 450);
  await expect(tabs.nth(0)).toHaveAttribute("aria-label", `Tag 1: ${tabNames[1]}`);
  await expect(tabs.nth(1)).toHaveAttribute("aria-label", `Tag 2: ${tabNames[0]}`);
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");

  // Mehrfachauswahl: zwei Übungen auf einmal auf 4 Sätze setzen, Rest bleibt
  await page.getByRole("button", { name: "Auswählen" }).click();
  await page.getByRole("checkbox", { name: `${before[1]} auswählen` }).click();
  await page.getByRole("checkbox", { name: `${before[0]} auswählen` }).click();
  await page.getByRole("button", { name: "Ändern" }).click();
  await page.getByLabel("Für alle: Sätze").fill("4");
  await page.getByRole("button", { name: "Übernehmen" }).click();
  await expect(page.getByRole("button", { name: `${before[0]}: 4 Sätze ändern` })).toBeVisible();
  await expect(page.getByRole("button", { name: `${before[1]}: 4 Sätze ändern` })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(`^${escape(before[0])}: Pause \\d`) })).toBeVisible();

  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page).toHaveURL(/\/training\?updated=version/, { timeout: 15000 });
  const { data: saved } = await db
    .from("training_days")
    .select("name, position, planned_exercises(exercise_id, sets, rest_seconds, position), training_plan_versions!inner(plan_id, version)")
    .eq("user_id", u.id)
    .eq("training_plan_versions.plan_id", plan!.id)
    .eq("training_plan_versions.version", plan!.current_version + 1)
    .order("position");
  expect(saved!.map((d) => d.name)).toEqual([tabNames[1], tabNames[0], ...tabNames.slice(2)]);
  const moved = saved![1].planned_exercises.sort((a, b) => a.position - b.position);
  expect(moved.slice(0, 2).map((e) => e.sets)).toEqual([4, 4]);
  expect(moved.every((e) => e.rest_seconds > 0)).toBe(true);
});
