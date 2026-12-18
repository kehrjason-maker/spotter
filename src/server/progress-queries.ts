import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, todayInZone, weekStart } from "@/lib/dates";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { goalProgress, type GoalData, type GoalKind, type GoalProgress, type TrainingGoal } from "@/lib/domain/progress/goals";
import type { StrengthSession } from "@/lib/domain/progress/strength-analysis";
import type { SessionPerformance } from "@/lib/domain/progression/engine";
import { isDoneWorkingSet } from "@/lib/domain/workout/sets";
import { canonicalExerciseId } from "@/lib/domain/exercises/duplicates";

type Db = SupabaseClient;

interface StrengthRowDb {
  exercise_id: string;
  session_id: string;
  workout_sessions: { started_at: string; status: string | null; is_deload: boolean | null };
  workout_sets: { set_type: string; weight_kg: number | string | null; reps: number | null; rir: number | string | null; duration_seconds: number | null; completed_at: string | null; deleted_at: string | null; position: number }[];
}

type DatedSession = StrengthSession & { startedAt: string };

/** Obergrenze für die Kraftanalyse (Übungseinträge); entspricht Jahren an Training. */
const STRENGTH_PAGE = 1000;
const STRENGTH_MAX_PAGES = 10;

/**
 * Alle ausgewerteten Einheiten je Übung (zusammengeführte Dubletten unter einer ID), älteste zuerst,
 * mit lokalem Datum in der Zeitzone des Nutzers. Eine Abfrage (seitenweise nur bei sehr langer Historie)
 * für Kraftanalyse, Ziele und Übungsliste. Nur erledigte Sätze mit Wiederholungen, keine Aufwärmsätze.
 */
export async function getStrengthHistory(db: Db, userId: string, timeZone: string): Promise<Map<string, DatedSession[]>> {
  const rows: StrengthRowDb[] = [];
  for (let page = 0; page < STRENGTH_MAX_PAGES; page++) {
    const { data, error } = await db
      .from("workout_exercises")
      .select("exercise_id, session_id, workout_sessions!inner(started_at, status, is_deload, finalized_at), workout_sets(set_type, weight_kg, reps, rir, duration_seconds, completed_at, deleted_at, position)")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("workout_sessions.finalized_at", "is", null)
      .order("id")
      .range(page * STRENGTH_PAGE, page * STRENGTH_PAGE + STRENGTH_PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as StrengthRowDb[]));
    if ((data?.length ?? 0) < STRENGTH_PAGE) break;
  }
  const out = new Map<string, DatedSession[]>();
  for (const r of rows) {
    const sets = r.workout_sets
      .filter((x) => !x.deleted_at && (x.reps ?? 0) > 0 && isDoneWorkingSet({ type: x.set_type, reps: x.reps, durationSeconds: x.duration_seconds, completedAt: x.completed_at }))
      .sort((a, b) => a.position - b.position)
      .map((x) => ({ weightKg: x.weight_kg === null ? 0 : Number(x.weight_kg), reps: x.reps ?? 0, rir: x.rir === null ? null : Number(x.rir), type: x.set_type }));
    if (!sets.length) continue;
    const id = canonicalExerciseId(r.exercise_id);
    const list = out.get(id) ?? [];
    // Dieselbe Übung zweimal in einer Einheit (z. B. Dublette): zu einer Einheit zusammenfassen.
    const same = list.find((x) => x.id === r.session_id);
    if (same) same.sets.push(...sets);
    else
      list.push({
        id: r.session_id,
        date: todayInZone(timeZone, new Date(r.workout_sessions.started_at)),
        startedAt: r.workout_sessions.started_at,
        aborted: r.workout_sessions.status === "aborted",
        deload: Boolean(r.workout_sessions.is_deload),
        sets,
      });
    out.set(id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  return out;
}

export interface ProgressOverview {
  /** Ausgewertete Einheiten je Übung (älteste zuerst) */
  strength: Map<string, StrengthSession[]>;
  /** Angepinnte Übungen (leer, solange die Spalte aus Migration 20261218000001 fehlt) */
  pinned: Set<string>;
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

export async function getProgressOverview(db: Db, userId: string, today: string, timeZone: string): Promise<ProgressOverview> {
  // Ziele, Verlauf, angepinnte Übungen und Wochenzähler sind unabhängig voneinander: parallel laden.
  const [goalsRes, strength, pinsRes, counts] = await Promise.all([
    db.from("training_goals").select("id, kind, exercise_id, muscle_id, target_value, baseline_value, created_at").eq("user_id", userId).is("archived_at", null).order("created_at"),
    getStrengthHistory(db, userId, timeZone),
    db.from("exercise_preferences").select("exercise_id").eq("user_id", userId).not("pinned_at", "is", null),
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
  // Für die Ziele: Einheiten je Übung, neueste zuerst (auch unter der ID, mit der das Ziel angelegt wurde).
  const performance = (id: string): SessionPerformance[] =>
    [...(strength.get(canonicalExerciseId(id)) ?? [])].reverse().map((x) => ({ date: x.startedAt, sets: x.sets, aborted: x.aborted }));
  const history: Record<string, SessionPerformance[]> = {};
  for (const id of strength.keys()) history[id] = performance(id);
  for (const g of goals) if (g.exerciseId) history[g.exerciseId] = performance(g.exerciseId);
  const data: GoalData = { history, ...counts };
  const lastDate = (id: string) => strength.get(id)?.at(-1)?.startedAt ?? "";
  return {
    strength,
    pinned: new Set(pinsRes.error ? [] : (pinsRes.data ?? []).map((r) => canonicalExerciseId(r.exercise_id as string))),
    goals: goals.map((goal) => ({ goal, progress: goalProgress(goal, data) })),
    goalsAvailable,
    trainedExerciseIds: [...strength.keys()].sort((a, b) => lastDate(b).localeCompare(lastDate(a))),
  };
}
