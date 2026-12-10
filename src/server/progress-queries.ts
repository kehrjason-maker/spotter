import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, weekStart } from "@/lib/dates";
import { loadModeOf } from "@/lib/domain/exercises/load-mode";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { goalProgress, type GoalData, type GoalKind, type GoalProgress, type TrainingGoal } from "@/lib/domain/progress/goals";
import { strengthOverview, type StrengthRow } from "@/lib/domain/progress/strength";
import type { SessionPerformance } from "@/lib/domain/progression/engine";
import { isDoneWorkingSet } from "@/lib/domain/workout/sets";
import { getExerciseHistory } from "@/server/workout-queries";
import { canonicalExerciseId } from "@/lib/domain/exercises/duplicates";

type Db = SupabaseClient;

/** Übungen, die der Nutzer in ausgewerteten Trainings gemacht hat (neueste zuerst). */
export async function getTrainedExerciseIds(db: Db, userId: string, since: string): Promise<string[]> {
  const { data, error } = await db
    .from("workout_exercises")
    .select("exercise_id, workout_sessions!inner(started_at, finalized_at)")
    .eq("user_id", userId)
    .is("deleted_at", null)
    .gte("workout_sessions.started_at", since)
    .not("workout_sessions.finalized_at", "is", null)
    .order("client_updated_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  // Zusammengeführte Dubletten erscheinen als eine Übung (Verlauf fasst beide IDs zusammen).
  return [...new Set((data ?? []).map((r) => canonicalExerciseId(r.exercise_id as string)))];
}

export interface ProgressOverview {
  strength: StrengthRow[];
  weeks: number;
  goals: { goal: TrainingGoal; progress: GoalProgress }[];
  /** false, wenn die Tabelle für Ziele (Migration 0013) noch fehlt */
  goalsAvailable: boolean;
  /** Übungen für die Zielauswahl: zuletzt trainierte zuerst */
  trainedExerciseIds: string[];
}

interface WeekSessionRow {
  started_at: string;
  status: string;
  workout_exercises: { exercise_id: string; deleted_at: string | null; workout_sets: { set_type: string; reps: number | null; duration_seconds: number | null; completed_at: string | null; deleted_at: string | null }[] }[];
}

/** Trainings je Woche und direkte Trainingstage je Muskel (letzte vollständige Wochen, älteste zuerst). */
async function weeklyCounts(db: Db, userId: string, today: string, weeks: number) {
  const monday = weekStart(today);
  const from = addDays(monday, -7 * weeks);
  const { data, error } = await db
    .from("workout_sessions")
    .select("started_at, status, workout_exercises(exercise_id, deleted_at, workout_sets(set_type, reps, duration_seconds, completed_at, deleted_at))")
    .eq("user_id", userId)
    .not("finalized_at", "is", null)
    .gte("started_at", from)
    .lt("started_at", monday);
  if (error) throw error;
  const idx = (d: string) => Math.floor((Date.parse(weekStart(d.slice(0, 10))) - Date.parse(from)) / (7 * 86400000));
  const sessionsPerWeek = Array.from({ length: weeks }, () => 0);
  const muscleDays: Record<string, Set<string>[]> = {};
  for (const s of (data ?? []) as WeekSessionRow[]) {
    const w = idx(s.started_at);
    if (w < 0 || w >= weeks) continue;
    let trained = false;
    for (const e of s.workout_exercises ?? []) {
      if (e.deleted_at) continue;
      const done = e.workout_sets.some((x) => !x.deleted_at && isDoneWorkingSet({ type: x.set_type, reps: x.reps, durationSeconds: x.duration_seconds, completedAt: x.completed_at }));
      if (!done) continue;
      trained = true;
      for (const m of getExercise(e.exercise_id)?.primary ?? []) {
        muscleDays[m] ??= Array.from({ length: weeks }, () => new Set<string>());
        muscleDays[m][w].add(s.started_at.slice(0, 10));
      }
    }
    if (trained && s.status !== "aborted") sessionsPerWeek[w]++;
  }
  return {
    sessionsPerWeek,
    muscleDaysPerWeek: Object.fromEntries(Object.entries(muscleDays).map(([m, arr]) => [m, arr.map((x) => x.size)])),
  };
}

interface GoalRow {
  id: string;
  kind: GoalKind;
  exercise_id: string | null;
  muscle_id: string | null;
  target_value: number | string | null;
  baseline_value: number | string | null;
  created_at: string;
}

export async function getProgressOverview(db: Db, userId: string, today: string, weeks = 8): Promise<ProgressOverview> {
  // Ziele, trainierte Übungen und Wochenzähler sind unabhängig voneinander: parallel laden.
  const [goalsRes, trained, counts] = await Promise.all([
    db.from("training_goals").select("id, kind, exercise_id, muscle_id, target_value, baseline_value, created_at").eq("user_id", userId).is("archived_at", null).order("created_at"),
    getTrainedExerciseIds(db, userId, addDays(today, -365)),
    weeklyCounts(db, userId, today, 4),
  ]);
  const goalsAvailable = !goalsRes.error;
  const goals: TrainingGoal[] = ((goalsRes.data ?? []) as GoalRow[]).map((g) => ({
    id: g.id,
    kind: g.kind,
    exerciseId: g.exercise_id,
    muscleId: g.muscle_id,
    targetValue: g.target_value === null ? null : Number(g.target_value),
    baselineValue: g.baseline_value === null ? null : Number(g.baseline_value),
    createdAt: g.created_at,
  }));
  const ids = [...new Set([...trained, ...goals.map((g) => g.exerciseId).filter((x): x is string => Boolean(x))])];
  const historyMap = await getExerciseHistory(db, userId, ids, { maxSessions: 60 });
  const history: Record<string, SessionPerformance[]> = Object.fromEntries([...historyMap].map(([k, v]) => [k, v.map((x) => ({ date: x.date, sets: x.sets, aborted: x.aborted }))]));
  const data: GoalData = { history, ...counts };
  return {
    strength: strengthOverview(history, { today, weeks, mode: loadModeOf }),
    weeks,
    goals: goals.map((goal) => ({ goal, progress: goalProgress(goal, data) })),
    goalsAvailable,
    trainedExerciseIds: trained,
  };
}
