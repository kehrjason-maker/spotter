import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/dates";
import { compareVolume, directIndirectSets, effectiveSets, nutritionWeek, weightWeek, type NutritionWeek, type VolumeRow, type WeightWeek } from "@/lib/domain/report/weekly";
import { flexibleDays, weekProgress, weekSchedule, type DayOverride, type WeekProgress } from "@/lib/domain/training/week";
import { isDoneWorkingSet } from "@/lib/domain/workout/sets";
import { exerciseLookup, getCustomExercises } from "@/server/custom-exercises";
import { getActivePlan, getCurrentNutritionTarget, getSessionsBetween, getWeek, type WeightLogRow } from "@/server/queries";

export type ReportPeriod = { kind: "week"; monday: string } | { kind: "days"; from: string; days: number };

export interface WeeklyReport {
  /** Erster Tag des Zeitraums (bei Wochen der Montag). */
  monday: string;
  period: ReportPeriod;
  hasPlan: boolean;
  /** Wochenfortschritt nur bei Kalenderwochen; Einheiten zählen ohne abgebrochene. */
  training: Partial<WeekProgress> & { sessions: number; aborted: number; workingSets: number; plannedWorkingSets: number | null };
  volume: VolumeRow[];
  nutrition: NutritionWeek;
  weight: WeightWeek;
}

/**
 * Wochenrückblick für die Woche ab `monday`. Der Plan-Vergleich nutzt den aktuell aktiven Plan
 * (Einheiten früherer Planversionen werden ihrem fortgeführten Tag zugeordnet).
 */
export async function getWeeklyReport(
  db: SupabaseClient,
  userId: string,
  period: ReportPeriod,
  weightLogsP: WeightLogRow[] | Promise<WeightLogRow[]>,
  timeZone: string,
): Promise<WeeklyReport> {
  const monday = period.kind === "week" ? period.monday : period.from;
  const length = period.kind === "week" ? 7 : period.days;
  const sunday = addDays(monday, length - 1);
  const [plan, week, target, food, custom] = await Promise.all([
    getActivePlan(db, userId),
    period.kind === "week"
      ? getWeek(db, userId, monday, timeZone)
      : getSessionsBetween(db, userId, monday, addDays(monday, length), timeZone).then((sessions) => ({ sessions, overrides: [] as DayOverride[] })),
    getCurrentNutritionTarget(db, userId, sunday),
    db.from("food_logs").select("logged_date, kcal, protein_g").eq("user_id", userId).is("deleted_at", null).gte("logged_date", monday).lte("logged_date", sunday).limit(20000),
    getCustomExercises(db, userId),
  ]);
  if (food.error) throw food.error;
  const lookup = exerciseLookup(custom);
  const finalized = week.sessions.filter((s) => s.finalized_at);
  // Abgebrochene Einheiten zählen nicht als absolvierte Einheiten; ihre erledigten Sätze zählen trotzdem zum Volumen.
  const trained = finalized.filter((s) => s.status !== "aborted");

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
  const isWeek = period.kind === "week";
  // Planvergleich nur für Kalenderwochen (der Plan beschreibt eine Woche).
  const planned = plan && isWeek ? effectiveSets(days.flatMap((d) => d.planned_exercises.map((e) => ({ exerciseId: e.exercise_id, sets: e.sets }))), lookup) : null;
  const plannedWorkingSets = plan ? days.reduce((n, d) => n + d.planned_exercises.reduce((m, e) => m + e.sets, 0), 0) : null;
  const progress = isWeek ? weekProgress(weekSchedule(days, week.overrides, monday), week.sessions, flexibleDays(days).map((d) => d.id)) : {};

  return {
    monday,
    period,
    hasPlan: Boolean(plan) && isWeek,
    training: {
      ...progress,
      sessions: trained.length,
      aborted: finalized.length - trained.length,
      workingSets: done.reduce((n, d) => n + d.sets, 0),
      plannedWorkingSets,
    },
    volume: compareVolume(effectiveSets(done, lookup), planned, directIndirectSets(done, lookup)),
    nutrition: nutritionWeek(
      (food.data ?? []).map((r) => ({ date: r.logged_date as string, kcal: r.kcal === null ? null : Number(r.kcal), proteinG: r.protein_g === null ? null : Number(r.protein_g) })),
      monday,
      target ? { kcal: target.kcal, proteinG: target.protein_g } : null,
      length,
    ),
    weight: weightWeek(
      weightLogs.map((l) => ({ date: l.measured_on, weightKg: l.weight_kg })),
      monday,
      length,
    ),
  };
}
