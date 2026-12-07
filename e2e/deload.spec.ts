import { expect, test } from "@playwright/test";
import { admin, createConfirmedUser, login, onboard } from "./helpers";

// Leistungsabfall bei zwei Übungen in den letzten zwei Einheiten → Hinweis auf eine Entlastungswoche.
test("Entlastungswoche: Hinweis nur bei nachlassender Leistung @mobile", async ({ page }) => {
  test.setTimeout(60_000);
  const u = await createConfirmedUser("deload");
  await login(page, u.email, u.password);
  await onboard(page);
  await page.goto("/training");
  await expect(page.getByRole("region", { name: "Diese Woche" }).or(page.getByText("Diese Woche")).first()).toBeVisible();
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
});
