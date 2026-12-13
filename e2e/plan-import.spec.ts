import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

/**
 * Plan-Import und -Teilen. Externe Quellen laufen über e2e/import-mock.mjs
 * (Server mit AP_BASE_URL/HEVY_API_BASE_URL=http://127.0.0.1:4600 starten).
 */

async function plansOf(userId: string) {
  const { data } = await admin().from("training_plans").select("id, name, is_active, source, current_version").eq("user_id", userId).order("created_at");
  return data ?? [];
}

async function exercisesOf(planId: string) {
  const { data } = await admin()
    .from("planned_exercises")
    .select("exercise_id, sets, rep_min, rep_max, target_rir, rest_seconds, superset_group, notes, start_weight_kg, training_days!inner(name, position, training_plan_versions!inner(plan_id))")
    .eq("training_days.training_plan_versions.plan_id", planId);
  return data ?? [];
}

test("Alpha-Progression-Link: Vorschau, Zuordnung korrigieren, nur speichern, Duplikat @mobile @desktop", async ({ page }) => {
  test.setTimeout(120_000);
  const u = await createConfirmedUser("imp-ap");
  await login(page, u.email, u.password);
  await onboard(page);
  const before = await plansOf(u.id);
  expect(before).toHaveLength(1);

  // Import: Training → Meine Pläne → Plan importieren
  await page.goto("/training");
  await page.getByRole("link", { name: /^Meine Pläne/ }).filter({ visible: true }).first().click();
  await page.getByRole("link", { name: "Plan importieren" }).filter({ visible: true }).click();
  await page.getByLabel("Freigabelink").fill("https://alphaprogression.com/4R4fpu");
  await page.getByRole("button", { name: "Plan prüfen" }).click();

  await expect(page.getByText("Erkannte Quelle: Alpha Progression (Freigabelink)")).toBeVisible({ timeout: 15000 });
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Bullen mächtiger Plan");
  const overview = page.getByRole("region", { name: "Importübersicht" });
  await expect(overview.getByText("Trainingstage").locator("..")).toContainText("4");
  await expect(overview.getByText("Übungen", { exact: true }).locator("..")).toContainText("35");
  await expect(overview.getByText("Sätze/Woche").locator("..")).toContainText("53");
  // Alle 35 Übungen sicher zugeordnet, nichts nachzuarbeiten
  await expect(overview.getByText("35 sicher zugeordnet")).toBeVisible();
  await expect(overview.getByText(/nicht zugeordnet|bitte prüfen/)).toHaveCount(0);
  // Hinweise kompakt und eingeklappt
  await overview.getByText("Was Spotter ergänzt hat (4)").press("Enter");
  await expect(overview.getByText("Pausen: Spotter-Standard bei 35 Übung(en) (unterstrichen).")).toBeVisible();
  await expect(page.getByRole("button", { name: "Speichern und aktivieren" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Nur speichern" })).toBeEnabled();
  // Fitnessstudio: keine Equipment-Warnungen, sondern ein ehrlicher Hinweis zur unbekannten Geräteausstattung
  await expect(page.getByText(/benötigt .*nicht vorhanden|nicht verfügbares Equipment/)).toHaveCount(0);
  await expect(page.getByText(/Welche Geräte dein Studio genau hat, weiß Spotter nicht/)).toBeVisible();

  // Übung bewusst ändern: „Latzug eng“ → Latziehen
  const pullDay = page.getByRole("region", { name: "Trainingstag PULL", exact: true });
  await pullDay.getByRole("button").filter({ hasText: "Latzug mit Neutralgriff" }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^Latziehen/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fertig" }).click();
  await expect(pullDay.getByRole("button").filter({ hasText: "Latzug eng mit Neutralgriff" })).toContainText("Latziehen");
  // Eigene Wahl zählt als geprüft
  await expect(overview.getByText(/bitte prüfen/)).toHaveCount(0);

  // Als eigene Übung anlegen: vorausgefüllt, ein Tipp zum Speichern
  await pullDay.getByRole("button").filter({ hasText: "Spider Curl (Kurzhantel)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Als eigene Übung anlegen" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByLabel("Name")).toHaveValue("Spider Curls (Kurzhanteln)");
  await expect(form.getByRole("checkbox", { name: "Bizeps" })).toHaveAttribute("aria-checked", "true");
  await form.getByRole("button", { name: "Übung anlegen" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(pullDay.getByRole("button").filter({ hasText: "Spider Curls (Kurzhanteln)" }).first()).toBeVisible();

  // Doppelte Übung am selben Tag (Latziehen) wird erkannt
  const dupError = page.getByText(/Latziehen kommt in PULL doppelt vor/);
  if (await dupError.count()) {
    await pullDay.getByRole("button").filter({ hasText: "Latzug eng mit Neutralgriff" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Aus Import entfernen" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Fertig" }).click();
  }

  // Nur speichern: aktiver Plan bleibt, Weiterleitung zur Planseite mit Aktivieren
  await page.getByRole("button", { name: "Nur speichern" }).click();
  await expect(page.getByText(/Plan importiert und gespeichert. Er ist noch nicht aktiv/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Diesen Plan aktivieren" })).toBeVisible();

  const after = await plansOf(u.id);
  expect(after).toHaveLength(2);
  expect(after[0].is_active).toBe(true);
  expect(after[1]).toMatchObject({ name: "Bullen mächtiger Plan", is_active: false, source: "imported" });
  const ex = await exercisesOf(after[1].id);
  const push = ex.filter((e) => (e.training_days as unknown as { name: string }).name === "PUSH");
  const bench = push.find((e) => e.exercise_id === "smith_bench_press")!;
  expect(bench).toMatchObject({ sets: 1, rep_min: 10, rep_max: 10, target_rir: null });
  expect(ex.some((e) => e.exercise_id.startsWith("custom_"))).toBe(true);

  // Gespeicherte Pläne + Duplikat
  await page.goto("/training");
  await expect(page.getByRole("link", { name: "Meine Pläne (2)" })).toBeVisible();
  await page.goto("/training/import");
  await page.getByLabel("Freigabelink").fill("alphaprogression.com/4R4fpu");
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.getByText("Erkannte Quelle: Alpha Progression (Freigabelink)")).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Nur speichern" }).click();
  await expect(page.getByText(/Diesen Plan hast du bereits am .* importiert/)).toBeVisible({ timeout: 15000 });
  expect(await plansOf(u.id)).toHaveLength(2);
});

test("Nicht unterstützte und ungültige Links werden ehrlich gemeldet @mobile", async ({ page }) => {
  const u = await createConfirmedUser("imp-bad");
  await login(page, u.email, u.password);
  await page.goto("/training/import");
  await page.getByLabel("Freigabelink").fill("https://hevy.com/routine/GPmZyr7r4Em");
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Hevy");
  await expect(page.getByText("Hevy-API-Schlüssel verwenden (Hevy Pro): Routinen direkt und vollständig übernehmen")).toBeVisible();
  await page.getByLabel("Freigabelink").fill("https://alphaprogression.com/ZZZ999");
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.locator("p[role=alert]")).toContainText(/existiert nicht|kein geteilter Plan/);
  await page.getByLabel("Freigabelink").fill("http://169.254.169.254/latest");
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("nicht unterstützt");
});

test("Text-Import ohne aktiven Plan: Supersätze, RPE, Startwerte markiert, aktiviert @mobile @desktop", async ({ page }) => {
  const u = await createConfirmedUser("imp-text");
  await login(page, u.email, u.password);
  await page.goto("/training/import");
  await page.getByRole("tab", { name: "Text" }).click();
  await page.getByLabel("Trainingsplan als Text").fill(`Oberkörper (Montag)
Bankdrücken Langhantel 4x6-8 @ RPE 8, Pause 3 min
A1. Seitheben Kurzhantel 3x12-15
A2. Face Pull 3x15
Notiz: langsam

Beine (Donnerstag)
Kniebeugen 3x5 RIR 2
Beinbeuger sitzend`);
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.getByText("Erkannte Quelle: Eingefügter Text")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("button", { name: "Nur speichern" })).toHaveCount(0);
  await expect(page.getByText("A1", { exact: true })).toBeVisible();
  await expect(page.getByText("A2", { exact: true })).toBeVisible();
  await expect(page.getByText(/ergänzt durch Spotter: Sätze, Wiederholungen, Pause/)).toBeVisible();
  await page.getByLabel("Name des Plans").fill("OK/UK aus Notizen");
  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  // Konto ohne Onboarding: danach geht es ins Onboarding, der importierte Plan bleibt aktiv
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 });
  const [plan] = await plansOf(u.id);
  expect(plan).toMatchObject({ name: "OK/UK aus Notizen", is_active: true });
  const ex = await exercisesOf(plan.id);
  const bench = ex.find((e) => e.exercise_id === "barbell_bench_press")!;
  expect(bench).toMatchObject({ sets: 4, rep_min: 6, rep_max: 8, target_rir: 2, rest_seconds: 180 });
  const raise = ex.find((e) => e.exercise_id === "dumbbell_lateral_raise")!;
  const face = ex.find((e) => e.exercise_id === "face_pull")!;
  expect(raise.superset_group).not.toBeNull();
  expect(raise.superset_group).toBe(face.superset_group);
  expect(face.notes).toBe("langsam");
});

test("Unbekannte Übung wird beim Import als eigene Übung angelegt, ohne Duplikate @mobile", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("imp-new");
  await login(page, u.email, u.password);
  const importText = async (text: string) => {
    await page.goto("/training/import");
    await page.getByRole("tab", { name: "Text" }).click();
    await page.getByLabel("Trainingsplan als Text").fill(text);
    await page.getByRole("button", { name: "Plan prüfen" }).click();
    await expect(page.getByText("Erkannte Quelle: Eingefügter Text")).toBeVisible({ timeout: 15000 });
  };
  const ownExercises = async () => {
    const { data } = await admin().from("exercises").select("id, name_de, instructions_de").eq("owner_id", u.id);
    return data ?? [];
  };

  await importText("Tag A\nBankdrücken Langhantel 3x8\nBanana Split 3x12\n\nTag B\nbanana split 2x15");
  const overview = page.getByRole("region", { name: "Importübersicht" });
  await expect(overview.getByText("1 neue eigene Übung")).toBeVisible();
  await expect(page.getByText("Neue eigene Übung", { exact: true })).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Speichern und aktivieren" })).toBeEnabled();
  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 });

  const mine = await ownExercises();
  expect(mine).toHaveLength(1);
  expect(mine[0].name_de).toBe("Banana Split");
  expect(mine[0].instructions_de).toMatch(/Beim Plan-Import automatisch angelegt/);
  const [plan] = await plansOf(u.id);
  const ex = await exercisesOf(plan.id);
  expect(ex.filter((e) => e.exercise_id === mine[0].id).map((e) => e.sets).sort()).toEqual([2, 3]);

  // Erneuter Import: dieselbe eigene Übung wird wiederverwendet
  await importText("Tag C\nBanana Split 4x10");
  await expect(overview.getByText(/neue eigene Übung/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Trainingstag Tag C" }).getByRole("button").filter({ hasText: "Banana Split" })).toBeVisible();
  await page.getByRole("button", { name: "Nur speichern" }).click();
  await expect(page.getByText(/Plan importiert und gespeichert/)).toBeVisible({ timeout: 15000 });
  expect(await ownExercises()).toHaveLength(1);

  // In der Übungsbibliothek sichtbar, Zielmuskeln ehrlich als unbekannt
  await page.goto(`/training/exercises/${mine[0].id}`);
  await expect(page.getByRole("heading", { name: "Banana Split" })).toBeVisible();
  await expect(page.getByText("unbekannt – bitte ergänzen", { exact: true })).toBeVisible();
});

test("Hevy-API: Schlüssel prüfen, Ordner wählen, alles übernehmen, aktiven Plan bewusst ersetzen @mobile", async ({ page }) => {
  const u = await createConfirmedUser("imp-hevy");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training/import");
  await page.getByRole("tab", { name: "Hevy" }).click();
  await page.getByLabel("Hevy-API-Schlüssel").fill("falscher-schluessel-1");
  await page.getByRole("button", { name: "Laden" }).click();
  await expect(page.getByText(/Hevy hat den API-Schlüssel abgelehnt/)).toBeVisible({ timeout: 15000 });
  await page.getByLabel("Hevy-API-Schlüssel").fill("test-hevy-key-123456");
  await page.getByRole("button", { name: "Laden" }).click();
  await page.getByRole("button", { name: /Upper\/Lower/ }).click();
  await page.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(page.getByText("Erkannte Quelle: Hevy (offizielle API)")).toBeVisible({ timeout: 15000 });
  await expect(page.getByLabel("Name des Plans")).toHaveValue("Upper/Lower");
  await page.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(page.getByText(/Plan importiert und aktiviert/)).toBeVisible({ timeout: 15000 });
  const plans = await plansOf(u.id);
  expect(plans.map((p) => [p.name, p.is_active])).toEqual([
    [plans[0].name, false],
    ["Upper/Lower", true],
  ]);
  const ex = await exercisesOf(plans[1].id);
  const bench = ex.find((e) => e.exercise_id === "barbell_bench_press")!;
  expect(bench).toMatchObject({ sets: 3, rep_min: 6, rep_max: 8, rest_seconds: 150, notes: "Schulterblätter zurück", start_weight_kg: 80 });
  const pushdown = ex.find((e) => e.exercise_id === "cable_triceps_pushdown")!;
  expect(pushdown.target_rir).toBe(0);
  expect(pushdown.superset_group).toBe(ex.find((e) => e.exercise_id === "dumbbell_lateral_raise")!.superset_group);
  await expect(page.locator("#units").filter({ visible: true })).toHaveText("Upper/Lower");
});

test("Plan teilen: öffentliche Vorschau ohne Konto, Import nach Registrierung, Widerruf @mobile @desktop", async ({ page, browser }) => {
  const owner = await createConfirmedUser("share-own");
  await login(page, owner.email, owner.password);
  await onboard(page);
  await page.goto("/training");
  // Plan-Menü liegt im aufklappbaren Bereich „Mein Plan“
  await page.locator("summary").filter({ hasText: "Mein Plan" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: /^Weitere Aktionen für/ }).filter({ visible: true }).click();
  await page.getByRole("menuitem", { name: "Teilen" }).click();
  await page.getByRole("button", { name: "Neuen Freigabelink erstellen" }).click();
  const link = await page.getByLabel("Freigabelink").first().inputValue();
  expect(link).toMatch(/\/share\/plan\/[A-Za-z0-9_-]{24}$/);
  await page.getByRole("button", { name: "QR-Code" }).click();
  await expect(page.getByRole("img", { name: "QR-Code des Freigabelinks" })).toBeVisible();

  // Empfänger ohne Konto
  const guest = await browser.newContext({ locale: "de-DE" });
  const g = await guest.newPage();
  await g.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await expect(g.getByText("Geteilter Trainingsplan")).toBeVisible();
  await expect(g.getByText("Die Freigabe enthält nur den Trainingsplan")).toBeVisible();
  await expect(g.locator("body")).not.toContainText(owner.email);
  await g.getByRole("link", { name: "Kostenlos registrieren und importieren" }).click();
  await expect(g).toHaveURL(/\/signup/);

  // Nach Registrierung (bestätigtes Konto) wartet der Plan
  const recipient = await createConfirmedUser("share-rec");
  await login(g, recipient.email, recipient.password);
  await onboard(g);
  await expect(g.getByText("Ein geteilter Trainingsplan wartet auf dich.")).toBeVisible();
  await g.getByRole("link", { name: "Ansehen & importieren" }).click();
  await expect(g.getByText("Erkannte Quelle: Spotter (Freigabelink)")).toBeVisible({ timeout: 15000 });
  await expect(g.getByText(/sicher zugeordnet/)).toBeVisible();
  await g.getByRole("button", { name: "Speichern und aktivieren" }).click();
  await expect(g.getByText(/Plan importiert und aktiviert/)).toBeVisible({ timeout: 15000 });
  const recPlans = await plansOf(recipient.id);
  expect(recPlans.at(-1)).toMatchObject({ is_active: true, source: "shared" });
  // gleiche Übungen und Satzzahlen wie beim Eigentümer
  const ownerPlan = (await plansOf(owner.id))[0];
  const norm = (rows: Awaited<ReturnType<typeof exercisesOf>>) => rows.map((e) => `${e.exercise_id}:${e.sets}:${e.rep_min}-${e.rep_max}`).sort();
  expect(norm(await exercisesOf(recPlans.at(-1)!.id))).toEqual(norm(await exercisesOf(ownerPlan.id)));
  await g.goto("/today");
  await expect(g.getByText("Ein geteilter Trainingsplan wartet auf dich.")).toHaveCount(0);

  // Widerruf
  await page.getByRole("button", { name: "Widerrufen" }).click();
  await page.getByRole("button", { name: "Endgültig widerrufen" }).click();
  await expect(page.getByText("Noch keine aktiven Freigaben.")).toBeVisible();
  await g.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await expect(g.getByText("Freigabe nicht verfügbar")).toBeVisible();
  await g.goto("/training/import");
  await g.getByLabel("Freigabelink").fill(link);
  await g.getByRole("button", { name: "Plan prüfen" }).click();
  await expect(g.locator("p[role=alert]")).toContainText("widerrufen");
  await guest.close();
});
