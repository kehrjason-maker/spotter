import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

const berlinToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

test.use({ actionTimeout: 10_000 });

async function insertBench(db: ReturnType<typeof admin>, userId: string, started: string, finished: string) {
  const sid = crypto.randomUUID();
  expect((await db.from("workout_sessions").insert({ id: sid, user_id: userId, name: "Extra", is_spontaneous: true, status: "completed", started_at: started, finished_at: finished, finalized_at: finished })).error).toBeNull();
  const weId = crypto.randomUUID();
  expect((await db.from("workout_exercises").insert({ id: weId, session_id: sid, user_id: userId, position: 0, exercise_id: "barbell_bench_press" })).error).toBeNull();
  const sets = ["warmup", "working", "working", "working"].map((type, i) => ({ id: crypto.randomUUID(), workout_exercise_id: weId, user_id: userId, position: i, set_type: type, weight_kg: 60, reps: 8, rir: 2, completed_at: finished }));
  expect((await db.from("workout_sets").insert(sets)).error).toBeNull();
}

// Letzte Woche: eine Einheit (Bankdrücken 3 Sätze, davon 1 Aufwärmsatz), zwei Ernährungstage, Gewicht in beiden Wochen.
test("Auswertung: Training, Volumen je Muskel, Ernährung, Gewicht @mobile @desktop", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("weekly");
  await login(page, u.email, u.password);
  await onboard(page);
  const db = admin();
  const today = berlinToday();
  const monday = addDays(mondayOf(today), -7);
  const { data: t } = await db.from("nutrition_targets").select("id, kcal, protein_g").eq("user_id", u.id).single();
  await db.from("nutrition_targets").update({ effective_from: addDays(monday, -14) }).eq("id", t!.id);

  await insertBench(db, u.id, `${addDays(monday, 2)}T17:00:00Z`, `${addDays(monday, 2)}T18:00:00Z`);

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

  // Standard ist die laufende Woche (bisher nur das Gewicht aus dem Onboarding, kein Training).
  await page.goto("/progress");
  // Der Trainingsbericht ist auf „Fortschritt“ eingeklappt
  await page.locator("#report summary").filter({ visible: true }).click();
  const card = page.getByRole("region", { name: "Auswertung" });
  await expect(card.getByRole("link", { name: "Diese Woche" })).toHaveAttribute("aria-current", "page");
  await expect(card.getByText(/läuft · Stand heute/)).toBeVisible();
  await expect(card.getByText(/Noch keine Einheit abgeschlossen; dein Plan sieht \d+ Arbeitssätze pro Woche vor/)).toBeVisible();
  await expect(card.getByRole("link", { name: "Nächste Woche" })).toHaveCount(0);

  await card.getByRole("link", { name: "Vorwoche" }).press("Enter");
  await expect(card.getByRole("link", { name: "Vorwoche" })).toHaveAttribute("aria-current", "page");
  await expect(card.getByText(/abgeschlossener Wochenrückblick/)).toBeVisible();
  await expect(card.getByText("1 zusätzliche Einheit")).toBeVisible();
  await expect(card.getByText(/^Arbeitssätze/)).toBeVisible();
  await expect(card.getByText(/3 von \d+ geplanten Arbeitssätzen absolviert/)).toBeVisible();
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
  await expect(card.getByText(/^Woche ab /)).toBeVisible();
  await expect(card.getByText("Keine Einträge im Tagebuch.")).toBeVisible();
  await expect(card.getByText("Gewichtstrend (Vorwoche fehlt)")).toBeVisible();
  await expect(card.getByText(/Keine Einheit abgeschlossen; dein Plan sieht \d+ Arbeitssätze pro Woche vor/)).toBeVisible();
  await card.getByRole("link", { name: "Nächste Woche" }).press("Enter");
  await expect(card.getByRole("link", { name: "Vorwoche" })).toHaveAttribute("aria-current", "page");
  await card.getByRole("link", { name: "Nächste Woche" }).press("Enter");
  await expect(card.getByText(/läuft · Stand heute/)).toBeVisible();

  // 30 Tage umfassen die Einheit der Vorwoche.
  await card.getByRole("link", { name: "30 Tage" }).press("Enter");
  await expect(card.getByText("Letzte 30 Tage")).toBeVisible();
  await expect(card.getByText("Einheiten", { exact: true })).toBeVisible();
  await expect(card.getByText(/^Arbeitssätze/)).toBeVisible();
  await expect(card.getByText("Brust", { exact: true })).toBeVisible();
});

test("Auswertung: heutiges Training erscheint sofort in der laufenden Woche @mobile", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("weeklynow");
  await login(page, u.email, u.password);
  await onboard(page);
  const now = Date.now();
  await insertBench(admin(), u.id, new Date(now - 10 * 60_000).toISOString(), new Date(now - 60_000).toISOString());
  await page.goto("/progress");
  // Der Trainingsbericht ist auf „Fortschritt“ eingeklappt
  await page.locator("#report summary").filter({ visible: true }).click();
  const card = page.getByRole("region", { name: "Auswertung" });
  await expect(card.getByText(/läuft · Stand heute/)).toBeVisible();
  await expect(card.getByText("1 zusätzliche Einheit")).toBeVisible();
  await expect(card.getByText(/3 von \d+ geplanten Arbeitssätzen bisher absolviert/)).toBeVisible();
});
