import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";
import { fillAndCompleteFirstExercise, openDay, startNextUnit } from "./workout-helpers";

// Leistungsabfall bei zwei Übungen in den letzten zwei Einheiten → Hinweis auf eine Entlastungswoche.
test("Entlastungswoche: Hinweis nur bei nachlassender Leistung @mobile", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("deload");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training");
  await expect(page.locator("#units-list").filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Entlastungswoche empfehlenswert" })).toHaveCount(0);

  const db = admin();
  const now = Date.now();
  // Neueste zuerst: die beiden jüngsten Einheiten liegen deutlich unter den drei davor.
  const loads = [
    { daysAgo: 2, squat: 90, bench: 70 },
    { daysAgo: 5, squat: 90, bench: 70 },
    { daysAgo: 9, squat: 100, bench: 78 },
    { daysAgo: 12, squat: 100, bench: 78 },
    { daysAgo: 16, squat: 100, bench: 78 },
  ];
  for (const l of loads) {
    const started = new Date(now - l.daysAgo * 86_400_000).toISOString();
    const finished = new Date(now - l.daysAgo * 86_400_000 + 3_600_000).toISOString();
    const sid = crypto.randomUUID();
    const s = await db.from("workout_sessions").insert({ id: sid, user_id: u.id, name: "Test", is_spontaneous: true, status: "completed", started_at: started, finished_at: finished, finalized_at: finished });
    expect(s.error).toBeNull();
    for (const [pos, [ex, kg]] of ([["back_squat", l.squat], ["barbell_bench_press", l.bench]] as const).entries()) {
      const weId = crypto.randomUUID();
      expect((await db.from("workout_exercises").insert({ id: weId, session_id: sid, user_id: u.id, position: pos, exercise_id: ex })).error).toBeNull();
      const sets = [0, 1, 2].map((i) => ({ id: crypto.randomUUID(), workout_exercise_id: weId, user_id: u.id, position: i, set_type: "working", weight_kg: kg, reps: 5, rir: 2, completed_at: finished }));
      expect((await db.from("workout_sets").insert(sets)).error).toBeNull();
    }
  }
  await page.reload();
  const card = page.getByRole("region", { name: "Entlastungswoche empfehlenswert" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Bei 2 von 2 Übungen ist die Leistung zwei Einheiten in Folge gesunken/)).toBeVisible();

  // Aus dem Hinweis direkt starten: Der Hinweis weicht dem Banner der laufenden Woche
  await card.getByRole("button", { name: "Entlastungswoche starten" }).click();
  await page.getByRole("dialog", { name: "Entlastungswoche starten?" }).getByRole("button", { name: "Entlastungswoche starten" }).click();
  await expect(page.getByRole("region", { name: "Entlastungswoche läuft" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Entlastungswoche empfehlenswert" })).toHaveCount(0);
});

test("Entlastungswoche: starten, halbe Sätze mit gleichem Gewicht, zählt nicht für Progression, vorzeitig beenden @mobile @desktop", async ({ page }) => {
  test.setTimeout(90_000);
  const u = await createConfirmedUser("deloadweek");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();

  // Normales Training: erste Übung 60 kg × 8 → offene Empfehlung für das nächste Mal
  await startNextUnit(page);
  const dayName = await page.getByRole("heading", { level: 1 }).innerText();
  const { name, count } = await fillAndCompleteFirstExercise(page, "60", "8");
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });
  await expect.poll(async () => (await db.from("progression_recommendations").select("status").eq("user_id", u.id)).data).toEqual([{ status: "open" }]);

  // Starten über das Planmenü
  await page.goto("/training");
  const { data: plan } = await db.from("training_plans").select("name").eq("user_id", u.id).eq("is_active", true).single();
  await page.getByRole("button", { name: `Weitere Aktionen für ${plan!.name}` }).filter({ visible: true }).click();
  await page.getByRole("menuitem", { name: "Entlastungswoche starten" }).click();
  const sheet = page.getByRole("dialog", { name: "Entlastungswoche starten?" });
  await expect(sheet.getByText("Halbe Satzzahl (aufgerundet)")).toBeVisible();
  await sheet.getByRole("button", { name: "Entlastungswoche starten" }).click();
  const banner = page.getByRole("region", { name: "Entlastungswoche läuft" });
  await expect(banner.getByText(/^Entlastungswoche bis /)).toBeVisible();
  const { data: weeks } = await db.from("deload_weeks").select("starts_on, ends_on").eq("user_id", u.id);
  expect(weeks).toHaveLength(1);
  expect((Date.parse(weeks![0].ends_on) - Date.parse(weeks![0].starts_on)) / 86_400_000).toBe(6);
  // Kein zweites Starten im Menü
  await page.getByRole("button", { name: `Weitere Aktionen für ${plan!.name}` }).filter({ visible: true }).click();
  await expect(page.getByRole("menuitem", { name: "Entlastungswoche starten" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // Tagesansicht und Training: halbe Sätze, RIR 4, gleiches Gewicht mit 2 Wdh. weniger
  const view = await openDay(page, dayName);
  await expect(view.getByText("Entlastungswoche:")).toBeVisible();
  await view.getByRole("button", { name: "Training starten" }).click();
  await expect(page).toHaveURL(/\/workout$/);
  const card = page.locator("main section").first();
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(name);
  await expect(card.getByLabel(/Satz \d+: Gewicht in kg/)).toHaveCount(Math.max(1, Math.ceil(count / 2)));
  await expect(card.getByText(/RIR 4$/)).toBeVisible();
  await expect(card.getByRole("button", { name: "Empfehlung vorbelegt: Entlastung · 60 kg × 6" })).toBeVisible();
  await expect(card.getByLabel(`${name}, Satz 1: Gewicht in kg`, { exact: true })).toHaveValue("60");
  for (let i = 1; i <= Math.ceil(count / 2); i++) await card.getByRole("button", { name: `${name}, Satz ${i} erledigt` }).click();
  await page.getByRole("button", { name: "Überspringen" }).click();
  await page.getByRole("button", { name: "Beenden" }).click();
  await page.getByRole("button", { name: "Training speichern" }).click();
  await expect(page).toHaveURL(/\/training\/history\/[0-9a-f-]{36}\?done=1/, { timeout: 15000 });

  // Gespeichert als Entlastung; die Empfehlung von vorher bleibt offen, keine neue entsteht
  await expect
    .poll(async () => (await db.from("workout_sessions").select("is_deload, finalized_at").eq("user_id", u.id).order("started_at")).data?.map((s) => [s.is_deload, Boolean(s.finalized_at)]))
    .toEqual([
      [false, true],
      [true, true],
    ]);
  expect((await db.from("progression_recommendations").select("status").eq("user_id", u.id)).data).toEqual([{ status: "open" }]);

  // CSV-Export aus dem Verlauf: eine Zeile je erledigtem Satz, Entlastungstraining markiert
  await page.goto("/training/history");
  await expect(page.getByRole("link", { name: "Trainings als CSV exportieren" })).toHaveAttribute("href", "/api/export/workouts");
  const res = await page.request.get("/api/export/workouts");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
  const lines = (await res.text()).replace(/^\uFEFF/, "").trimEnd().split("\r\n");
  expect(lines[0]).toBe("Datum;Uhrzeit;Training;Status;Entlastungswoche;Übung;Satz;Satztyp;Gewicht (kg);Wiederholungen;Dauer (s);RIR");
  const cells = lines.slice(1).map((l) => l.split(";")).filter((c) => c[5] === name && c[7] !== "Aufwärmsatz");
  const normal = cells.filter((c) => c[4] === "nein");
  const deload = cells.filter((c) => c[4] === "ja");
  expect(normal.length).toBe(count);
  expect(normal.every((c) => c[8] === "60" && c[9] === "8")).toBe(true);
  expect(deload.length).toBe(Math.ceil(count / 2));
  expect(deload.every((c) => c[8] === "60" && c[9] === "6")).toBe(true);

  // Vorzeitig beenden (am Starttag: Woche wird entfernt)
  await page.goto("/training");
  await page.getByRole("region", { name: "Entlastungswoche läuft" }).getByRole("button", { name: "Vorzeitig beenden" }).click();
  await page.getByRole("dialog", { name: "Entlastungswoche beenden?" }).getByRole("button", { name: "Beenden" }).click();
  await expect(page.getByRole("region", { name: "Entlastungswoche läuft" })).toHaveCount(0);
  expect((await db.from("deload_weeks").select("id").eq("user_id", u.id)).data).toEqual([]);
});
