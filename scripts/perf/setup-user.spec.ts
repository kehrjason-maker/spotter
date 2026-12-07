// Legt einen Messnutzer mit Plan an und speichert die Sitzung (für Lighthouse mit Anmeldung).
// Aufruf: PERF=1 npx playwright test scripts/perf/setup-user.spec.ts --project=mobile --config scripts/perf/playwright.perf.config.ts
// HISTORY=1: zusätzlich 12 Wochen erzeugter Verlauf (36 Einheiten, 84 Tage Ernährung, 84 Wiegungen),
// damit die Messung einem regelmäßigen Nutzer entspricht und nicht nur einem leeren Konto.
import { test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { admin, createConfirmedUser, login, onboard } from "../../e2e/helpers";

const EXERCISES = ["back_squat", "barbell_bench_press", "barbell_row", "overhead_press", "romanian_deadlift"];

async function seedHistory(userId: string) {
  const db = admin();
  const now = Date.now();
  const day = 86_400_000;
  for (let i = 0; i < 36; i++) {
    const t = now - (2 + i * 2.3) * day;
    const started = new Date(t).toISOString();
    const finished = new Date(t + 3_600_000).toISOString();
    const sid = crypto.randomUUID();
    const s = await db.from("workout_sessions").insert({ id: sid, user_id: userId, name: "Einheit", is_spontaneous: true, status: "completed", started_at: started, finished_at: finished, finalized_at: finished });
    if (s.error) throw s.error;
    const exRows = EXERCISES.map((ex, pos) => ({ id: crypto.randomUUID(), session_id: sid, user_id: userId, position: pos, exercise_id: ex }));
    const e = await db.from("workout_exercises").insert(exRows);
    if (e.error) throw e.error;
    const sets = exRows.flatMap((we, k) =>
      [0, 1, 2].map((p) => ({ id: crypto.randomUUID(), workout_exercise_id: we.id, user_id: userId, position: p, set_type: "working", weight_kg: 40 + k * 10 + (36 - i) * 0.5, reps: 8, rir: 2, completed_at: finished })),
    );
    const r = await db.from("workout_sets").insert(sets);
    if (r.error) throw r.error;
  }
  const iso = (d: number) => new Date(now - d * day).toISOString().slice(0, 10);
  const weights = Array.from({ length: 84 }, (_, d) => ({ user_id: userId, measured_on: iso(d + 1), weight_kg: 82 - (84 - d) * 0.02 }));
  const w = await db.from("weight_logs").insert(weights);
  if (w.error) throw w.error;
  const foods = Array.from({ length: 84 }, (_, d) =>
    (["breakfast", "lunch", "dinner", "snack"] as const).map((slot, k) => ({
      id: crypto.randomUUID(), user_id: userId, logged_date: iso(d + 1), meal_slot: slot, name_snapshot: `Mahlzeit ${k + 1}`, amount_g: 300, kcal: 600, protein_g: 40, carbs_g: 60, fat_g: 20,
    })),
  ).flat();
  const f = await db.from("food_logs").insert(foods);
  if (f.error) throw f.error;
}

test("Messnutzer anlegen", async ({ page, context }) => {
  test.setTimeout(120_000);
  const u = await createConfirmedUser("perf");
  await login(page, u.email, u.password);
  await onboard(page);
  if (process.env.HISTORY === "1") await seedHistory(u.id);
  const cookies = await context.cookies();
  const header = cookies.filter((c) => c.name.startsWith("sb-")).map((c) => `${c.name}=${c.value}`).join("; ");
  writeFileSync("/tmp/perf-cookie.txt", header);
  writeFileSync("/tmp/perf-user.json", JSON.stringify(u));
});
