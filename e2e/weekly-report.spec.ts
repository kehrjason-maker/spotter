import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

const berlinToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

test.use({ actionTimeout: 10_000 });

// Letzte Woche: eine Einheit (Bankdrücken 3 Sätze, davon 1 Aufwärmsatz), zwei Ernährungstage, Gewicht in beiden Wochen.
test("Wochenrückblick: Training, Volumen je Muskel, Ernährung, Gewicht @mobile @desktop", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("weekly");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const today = berlinToday();
  const monday = addDays(mondayOf(today), -7);
  const { data: t } = await db.from("nutrition_targets").select("id, kcal, protein_g").eq("user_id", u.id).single();
  await db.from("nutrition_targets").update({ effective_from: addDays(monday, -14) }).eq("id", t!.id);

  const started = `${addDays(monday, 2)}T17:00:00Z`;
  const finished = `${addDays(monday, 2)}T18:00:00Z`;
  const sid = crypto.randomUUID();
  expect((await db.from("workout_sessions").insert({ id: sid, user_id: u.id, name: "Extra", is_spontaneous: true, status: "completed", started_at: started, finished_at: finished, finalized_at: finished })).error).toBeNull();
  const weId = crypto.randomUUID();
  expect((await db.from("workout_exercises").insert({ id: weId, session_id: sid, user_id: u.id, position: 0, exercise_id: "barbell_bench_press" })).error).toBeNull();
  const sets = ["warmup", "working", "working", "working"].map((type, i) => ({ id: crypto.randomUUID(), workout_exercise_id: weId, user_id: u.id, position: i, set_type: type, weight_kg: 60, reps: 8, rir: 2, completed_at: finished }));
  expect((await db.from("workout_sets").insert(sets)).error).toBeNull();

  const food = [
    { date: addDays(monday, 1), kcal: 2000, protein_g: 150 },
    { date: addDays(monday, 3), kcal: 2400, protein_g: 130 },
    { date: addDays(monday, 3), kcal: null, protein_g: null },
    { date: addDays(monday, 4), kcal: null, protein_g: null },
  ].map((f) => ({ id: crypto.randomUUID(), user_id: u.id, logged_date: f.date, meal_slot: "lunch", name_snapshot: "Testessen", kcal: f.kcal, protein_g: f.protein_g }));
  expect((await db.from("food_logs").insert(food)).error).toBeNull();
  expect(
    (
      await db.from("weight_logs").upsert(
        [
          { user_id: u.id, measured_on: addDays(monday, -3), weight_kg: 80 },
          { user_id: u.id, measured_on: addDays(monday, 4), weight_kg: 79 },
        ],
        { onConflict: "user_id,measured_on,source" },
      )
    ).error,
  ).toBeNull();

  await page.goto("/progress");
  const card = page.getByRole("region", { name: "Wochenrückblick" });
  await expect(card.getByText("Letzte Woche")).toBeVisible();
  await expect(card.getByText("1 zusätzliche Einheit")).toBeVisible();
  await expect(card.getByText("Arbeitssätze", { exact: true })).toBeVisible();
  await expect(card.getByText(/Geplantes Wochenvolumen zu \d+ % erreicht/)).toBeVisible();
  await card.locator("summary", { hasText: /Alle \d+ Muskeln anzeigen/ }).press("Enter");
  const muscle = (name: string) => card.getByRole("listitem").filter({ hasText: name });
  await expect(muscle("Brust")).toContainText(/^Brust3 \/ \d+/);
  await expect(muscle("Trizeps")).toContainText("1,5");
  // Ernährung: Tag mit fehlender Kalorienangabe zählt nicht in den Schnitt.
  await expect(card.getByText("2.000")).toBeVisible();
  await expect(card.getByText(/3 von 7 Tagen erfasst, 2 davon mit Einträgen ohne Kalorienangabe/)).toBeVisible();
  await expect(card.getByText(/kg$/).first()).toBeVisible();

  // Vorwoche: nur eine Messung, keine Nullen für fehlende Daten
  await card.getByRole("link", { name: "Vorherige Woche" }).press("Enter");
  await expect(card.getByText("Keine Einträge im Tagebuch.")).toBeVisible();
  await expect(card.getByText("Gewichtstrend (Vorwoche fehlt)")).toBeVisible();
  await expect(card.getByText(/Keine Einheit abgeschlossen; dein Plan sieht \d+ effektive Sätze pro Woche vor/)).toBeVisible();
  await card.getByRole("link", { name: "Nächste Woche" }).press("Enter");
  await expect(card.getByText("Letzte Woche")).toBeVisible();
  await card.getByRole("link", { name: "Nächste Woche" }).press("Enter");
  await expect(card.getByText("Diese Woche (läuft)")).toBeVisible();
  await expect(card.getByRole("link", { name: "Nächste Woche" })).toHaveCount(0);
});
