import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/dates";
import { compareVolume, directIndirectSets, effectiveSets, nutritionWeek, weightWeek, type NutritionWeek, type VolumeRow, type WeightWeek } from "@/lib/domain/report/weekly";
import { flexibleDays, weekProgress, weekSchedule, type WeekProgress } from "@/lib/domain/training/week";
import { isDoneWorkingSet } from "@/lib/domain/workout/sets";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getActivePlan, getCurrentNutritionTarget, getWeek, type WeightLogRow } from "@/server/queries";

export interface WeeklyReport {
  monday: string;
  hasPlan: boolean;
  training: WeekProgress & { sessions: number; workingSets: number };
  volume: VolumeRow[];
  nutrition: NutritionWeek;
  weight: WeightWeek;
}

/**
 * Wochenrückblick für die Woche ab `monday`. Der Plan-Vergleich nutzt den aktuell aktiven Plan
 * (Einheiten früherer Planversionen werden ihrem fortgeführten Tag zugeordnet).
 */
export async function getWeeklyReport(db: SupabaseClient, userId: string, monday: string, weightLogsP: WeightLogRow[] | Promise<WeightLogRow[]>): Promise<WeeklyReport> {
  const sunday = addDays(monday, 6);
  const [plan, week, target, food, custom] = await Promise.all([
    getActivePlan(db, userId),
    getWeek(db, userId, monday),
    getCurrentNutritionTarget(db, userId, sunday),
    db.from("food_logs").select("logged_date, kcal, protein_g").eq("user_id", userId).is("deleted_at", null).gte("logged_date", monday).lte("logged_date", sunday).limit(2000),
    getCustomExercises(db, userId),
  ]);
  if (food.error) throw food.error;
  const lookup = exerciseLookup(custom);
  const finalized = week.sessions.filter((s) => s.finalized_at);

  const done: { exerciseId: string; sets: number }[] = [];
  if (finalized.length) {
    const { data, error } = await db
      .from("workout_exercises")
      .select("exercise_id, workout_sets(set_type, reps, duration_seconds, completed_at, deleted_at)")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .in(
        "session_id",
        finalized.map((s) => s.id),
      );
    if (error) throw error;
    type Row = { exercise_id: string; workout_sets: { set_type: string; reps: number | null; duration_seconds: number | null; completed_at: string | null; deleted_at: string | null }[] };
    for (const r of (data ?? []) as Row[]) {
      const sets = r.workout_sets.filter((s) => !s.deleted_at && isDoneWorkingSet({ type: s.set_type, reps: s.reps, durationSeconds: s.duration_seconds, completedAt: s.completed_at })).length;
      done.push({ exerciseId: r.exercise_id, sets });
    }
  }

  const weightLogs = await weightLogsP;
  const days = plan?.version.training_days ?? [];
  const planned = plan ? effectiveSets(days.flatMap((d) => d.planned_exercises.map((e) => ({ exerciseId: e.exercise_id, sets: e.sets }))), lookup) : null;
  const slots = weekSchedule(days, week.overrides, monday);

  return {
    monday,
    hasPlan: Boolean(plan),
    training: { ...weekProgress(slots, week.sessions, flexibleDays(days).map((d) => d.id)), sessions: finalized.length, workingSets: done.reduce((n, d) => n + d.sets, 0) },
    volume: compareVolume(effectiveSets(done, lookup), planned, directIndirectSets(done, lookup)),
    nutrition: nutritionWeek(
      (food.data ?? []).map((r) => ({ date: r.logged_date as string, kcal: r.kcal === null ? null : Number(r.kcal), proteinG: r.protein_g === null ? null : Number(r.protein_g) })),
      monday,
      target ? { kcal: target.kcal, proteinG: target.protein_g } : null,
    ),
    weight: weightWeek(
      weightLogs.map((l) => ({ date: l.measured_on, weightKg: l.weight_kg })),
      monday,
    ),
  };
}
