import "server-only";
import { availableEquipment } from "@/lib/domain/training/equipment";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Joint } from "@/lib/domain/exercises/types";
import type { SessionPerformance } from "@/lib/domain/progression/engine";
import type { ExercisePref, PastSession, PreviousSet, Recommendation, SetType, StoredSession, WorkoutContext, WorkoutTemplate } from "@/lib/domain/workout/session";
import type { WorkoutStatus } from "@/lib/domain/workout/status";
import { isDoneWorkingSet } from "@/lib/domain/workout/sets";
import { exerciseFamily } from "@/lib/domain/exercises/duplicates";
import type { FatigueAssessment } from "@/lib/domain/progression/engine";
import { fatigueFromHistory, type FatigueSessionInput } from "@/lib/domain/progression/fatigue";
import type { TrainingDayRow } from "@/server/queries";
import { activeDeload, deloadTemplate } from "@/lib/domain/training/deload";
import { addDays, startOfDayInZone } from "@/lib/dates";

type Db = SupabaseClient;

export interface ExerciseSession extends SessionPerformance {
  sessionId: string;
  workoutExerciseId: string;
  /** Lag in einer Entlastungswoche (zählt nicht für Progression). */
  deload?: boolean;
  /** Alle erledigten Arbeitssätze in Reihenfolge, inkl. Körpergewicht (weight null → 0). */
  rawSets: { weightKg: number | null; reps: number; rir: number | null; durationSeconds: number | null; type: SetType }[];
}

/** Vorwerte („Letztes Mal“) aus den erledigten Sätzen einer früheren Einheit. */
export function previousFrom(s: ExerciseSession | undefined): PreviousSet[] {
  // Drop-Sätze gehören nicht in die Satz-für-Satz-Vorlage (sie entstehen spontan nach einem Satz).
  return (s?.rawSets ?? []).filter((r) => r.type !== "drop").map((r) => ({ weightKg: r.weightKg, reps: r.reps, durationSeconds: r.durationSeconds, type: r.type }));
}

/** Hintergrund einer Übung für den Trainingsmodus: letzte Leistung mit Datum, kompakte Historie, Rekord. */
export interface ExerciseBackground {
  previous: PreviousSet[];
  previousDate: string | null;
  history: PastSession[];
  bestE1rm: number | null;
}

/** Anzahl früherer Einheiten, die im Trainingsmodus ohne Netz abrufbar sind. */
export const WORKOUT_HISTORY_SESSIONS = 5;

export function backgroundFrom(sessions: ExerciseSession[] | undefined, bestE1rm: number | null): ExerciseBackground {
  const list = sessions ?? [];
  return {
    previous: previousFrom(list[0]),
    previousDate: list[0]?.date ?? null,
    history: list.slice(0, WORKOUT_HISTORY_SESSIONS).map((s) => ({
      date: s.date,
      sets: s.rawSets.map((r) => ({ weightKg: r.weightKg, reps: r.reps, rir: r.rir, durationSeconds: r.durationSeconds, type: r.type })),
    })),
    bestE1rm,
  };
}

/**
 * Bisher bestes geschätztes 1RM je Übung aus den gespeicherten Rekorden (dieselbe Quelle wie die
 * Rekordanzeige). Fehlt ein Eintrag, gibt es noch keinen Rekord (nicht 0).
 */
export async function getBestE1rm(db: Db, userId: string, exerciseIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!exerciseIds.length) return out;
  const { data, error } = await db
    .from("personal_records")
    .select("exercise_id, value")
    .eq("user_id", userId)
    .eq("record_type", "e1rm")
    .in("exercise_id", [...new Set(exerciseIds)]);
  if (error) return out; // Rekord ist Zusatzinformation; ohne ihn weiter trainieren
  for (const r of data ?? []) {
    const v = Number(r.value);
    if (Number.isFinite(v) && v > (out.get(r.exercise_id) ?? 0)) out.set(r.exercise_id, v);
  }
  return out;
}

interface HistoryRow {
  id: string;
  exercise_id: string;
  session_id: string;
  workout_sessions: { started_at: string; finalized_at: string | null; status: string | null; is_deload: boolean };
  workout_sets: { set_type: string; weight_kg: number | null; reps: number | null; rir: number | null; duration_seconds: number | null; completed_at: string | null; deleted_at: string | null; position: number }[];
}

/**
 * Abgeschlossene (ausgewertete) Einheiten je Übung, neueste zuerst.
 * Nur erledigte Arbeitssätze mit Wiederholungen – identische Grundlage für
 * Vorbelegung, Rekorde, Empfehlungen und Verlauf.
 */
export async function getExerciseHistory(
  db: Db,
  userId: string,
  exerciseIds: string[],
  opts: { maxSessions?: number; excludeSessionId?: string } = {},
): Promise<Map<string, ExerciseSession[]>> {
  const out = new Map<string, ExerciseSession[]>();
  if (!exerciseIds.length) return out;
  // Zusammengeführte Dubletten (exercises/duplicates.ts) teilen ihren Verlauf: Ergebnis je angefragter ID.
  const requestedFor = new Map<string, string[]>();
  for (const id of new Set(exerciseIds)) for (const member of exerciseFamily(id)) requestedFor.set(member, [...(requestedFor.get(member) ?? []), id]);
  const { data, error } = await db
    .from("workout_exercises")
    .select("id, exercise_id, session_id, workout_sessions!inner(started_at, finalized_at, status, is_deload), workout_sets(set_type, weight_kg, reps, rir, duration_seconds, completed_at, deleted_at, position)")
    .eq("user_id", userId)
    .in("exercise_id", [...requestedFor.keys()])
    .is("deleted_at", null)
    .not("workout_sessions.finalized_at", "is", null)
    // Neueste zuerst, damit bei sehr langer Historie die ältesten Einträge wegfallen, nicht zufällige.
    .order("client_updated_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const rows = ((data ?? []) as unknown as HistoryRow[])
    .filter((r) => r.session_id !== opts.excludeSessionId)
    .sort((a, b) => b.workout_sessions.started_at.localeCompare(a.workout_sessions.started_at));
  for (const r of rows) {
    const sets = r.workout_sets
      .filter((s) => !s.deleted_at && isDoneWorkingSet({ type: s.set_type, reps: s.reps, durationSeconds: s.duration_seconds, completedAt: s.completed_at }))
      .sort((a, b) => a.position - b.position)
      .map((s) => ({
        weightKg: s.weight_kg === null ? null : Number(s.weight_kg),
        reps: s.reps ?? 0,
        rir: s.rir === null ? null : Number(s.rir),
        durationSeconds: s.duration_seconds,
        type: s.set_type as SetType,
      }));
    if (!sets.length) continue;
    for (const key of requestedFor.get(r.exercise_id) ?? [r.exercise_id]) {
      const list = out.get(key) ?? [];
      if (list.length >= (opts.maxSessions ?? 8)) continue;
      list.push({
        sessionId: r.session_id,
        workoutExerciseId: r.id,
        date: r.workout_sessions.started_at,
        aborted: r.workout_sessions.status === "aborted",
        deload: r.workout_sessions.is_deload,
        // Für Rekorde/Empfehlungen zählen nur Sätze mit Wiederholungen (Halteübungen haben keine).
        sets: sets.filter((s) => s.reps > 0).map((s) => ({ weightKg: s.weightKg ?? 0, reps: s.reps, rir: s.rir, type: s.type })),
        rawSets: sets,
      });
      out.set(key, list);
    }
  }
  return out;
}

export async function getOpenRecommendations(db: Db, userId: string, exerciseIds: string[]): Promise<Map<string, Recommendation>> {
  const out = new Map<string, Recommendation>();
  if (!exerciseIds.length) return out;
  const { data, error } = await db
    .from("progression_recommendations")
    .select("id, exercise_id, kind, reason, targets, created_at")
    .eq("user_id", userId)
    .eq("status", "open")
    .in("exercise_id", [...new Set(exerciseIds)])
    .order("created_at", { ascending: false });
  if (error) throw error;
  for (const r of data ?? []) {
    if (!out.has(r.exercise_id)) {
      out.set(r.exercise_id, { id: r.id, kind: r.kind, reason: r.reason, targets: r.targets as Recommendation["targets"] });
    }
  }
  return out;
}

/**
 * Vorlagen für alle Trainingstage eines Plans: Vorgaben, letzte Leistung, offene Empfehlung.
 * Zwei Abfragen für den ganzen Plan.
 */
export async function buildPlanTemplates(
  db: Db,
  userId: string,
  days: TrainingDayRow[],
  planVersionId: string,
  date: string,
  context: WorkoutContext | null = null,
): Promise<Map<string, WorkoutTemplate>> {
  const ids = days.flatMap((d) => d.planned_exercises.map((p) => p.exercise_id));
  const [history, recs, best, deload] = await Promise.all([
    getExerciseHistory(db, userId, ids, { maxSessions: WORKOUT_HISTORY_SESSIONS }),
    getOpenRecommendations(db, userId, ids),
    getBestE1rm(db, userId, ids),
    getDeloadState(db, userId, date),
  ]);
  const out = new Map<string, WorkoutTemplate>();
  for (const day of days) {
    const template: WorkoutTemplate = {
      name: day.name,
      planVersionId,
      trainingDayId: day.id,
      scheduledDate: date,
      context,
      exercises: day.planned_exercises.map((p) => ({
        exerciseId: p.exercise_id,
        plannedExerciseId: p.id,
        plan: {
          sets: p.sets,
          repMin: p.rep_min,
          repMax: p.rep_max,
          targetRir: p.target_rir === null ? null : Number(p.target_rir),
          restSeconds: p.rest_seconds,
        },
        warmupSets: p.warmup_sets,
        ...backgroundFrom(history.get(p.exercise_id), best.get(p.exercise_id) ?? null),
        recommendation: recs.get(p.exercise_id) ?? null,
        supersetGroup: p.superset_group ?? null,
      })),
    };
    // In einer Entlastungswoche: halbe Sätze, mehr Reserve, gleiches Gewicht (offene Empfehlungen ruhen).
    out.set(day.id, deload.active ? deloadTemplate(template) : template);
  }
  return out;
}

/**
 * Vorlage, um eine frühere Einheit zu wiederholen (spontanes Training, der Plan bleibt unberührt):
 * gleiche Übungen, Reihenfolge, Supersätze und Vorgaben; vorbelegt mit der jeweils letzten Leistung.
 */
export async function repeatTemplate(db: Db, userId: string, s: SessionDetail, date: string, context: WorkoutContext | null): Promise<WorkoutTemplate | null> {
  const exs = s.exercises.filter((e) => !e.skipped && e.sets.some((x) => x.completed_at));
  if (!exs.length) return null;
  const ids = exs.map((e) => e.exercise_id);
  const [history, best] = await Promise.all([getExerciseHistory(db, userId, ids, { maxSessions: WORKOUT_HISTORY_SESSIONS }), getBestE1rm(db, userId, ids)]);
  return {
    name: s.name,
    planVersionId: null,
    trainingDayId: null,
    scheduledDate: date,
    context,
    exercises: exs.map((e) => ({
      exerciseId: e.exercise_id,
      plannedExerciseId: null,
      plan: e.plan_snapshot,
      warmupSets: e.sets.filter((x) => x.set_type === "warmup" && x.completed_at).length,
      ...backgroundFrom(history.get(e.exercise_id), best.get(e.exercise_id) ?? null),
      recommendation: null,
      supersetGroup: e.superset_group,
    })),
  };
}

export function freeTemplate(date: string, context: WorkoutContext | null = null): WorkoutTemplate {
  return { name: "Freies Training", planVersionId: null, trainingDayId: null, scheduledDate: date, exercises: [], context };
}

/**
 * Ausstattung, Einschränkungen und Ausschlüsse aus den Trainingsangaben (für passende Alternativen)
 * sowie eigene Standardpausen und Notizen je Übung.
 */
function equipmentOf(location: string | null, stored: string[] | null) {
  const eq = availableEquipment(location, stored);
  return { equipment: eq.equipment, equipmentAssumed: eq.assumed };
}

async function getTrainingContextUncached(db: Db, userId: string): Promise<WorkoutContext | null> {
  const [{ data, error }, prefs] = await Promise.all([
    db.from("training_preferences").select("location, equipment, limitations, excluded_exercise_ids").eq("user_id", userId).maybeSingle(),
    getExercisePrefs(db, userId),
  ]);
  if (error || !data) return null;
  return {
    // Fitnessstudio = übliche Studioausstattung (gespeichert als leere Liste), siehe availableEquipment.
    ...equipmentOf(data.location, data.equipment),
    limitations: (data.limitations as Joint[]) ?? [],
    excludedExerciseIds: data.excluded_exercise_ids ?? [],
    exercisePrefs: prefs,
  };
}

async function getExercisePrefsUncached(db: Db, userId: string): Promise<Record<string, ExercisePref>> {
  // increment_kg gibt es erst ab Migration 0013; ohne die Spalte ohne Stufe weiterarbeiten.
  let res = await db.from("exercise_preferences").select("exercise_id, rest_seconds, note, increment_kg").eq("user_id", userId);
  if (res.error) res = (await db.from("exercise_preferences").select("exercise_id, rest_seconds, note").eq("user_id", userId)) as typeof res;
  if (res.error) return {};
  return Object.fromEntries(
    (res.data ?? []).map((r) => [r.exercise_id, { restSeconds: r.rest_seconds, note: r.note, incrementKg: r.increment_kg == null ? null : Number(r.increment_kg) }]),
  );
}

export interface SessionListRow {
  id: string;
  name: string;
  status: WorkoutStatus;
  is_spontaneous: boolean;
  started_at: string | null;
  finished_at: string | null;
  completion_ratio: number | null;
  finalized_at: string | null;
  paused_seconds: number;
}

export async function getRecentSessions(db: Db, userId: string, limit = 30): Promise<SessionListRow[]> {
  const { data, error } = await db
    .from("workout_sessions")
    .select("id, name, status, is_spontaneous, started_at, finished_at, completion_ratio, finalized_at, paused_seconds")
    .eq("user_id", userId)
    .not("started_at", "is", null)
    .order("started_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, completion_ratio: r.completion_ratio === null ? null : Number(r.completion_ratio) })) as SessionListRow[];
}

/** Trainings ab einem Zeitpunkt für den Trainingskalender (nur Kopfzeilen, nutzt den Index user_id/started_at). */
export async function getCalendarSessions(db: Db, userId: string, fromIso: string) {
  const { data, error } = await db
    .from("workout_sessions")
    .select("id, name, status, started_at, finalized_at")
    .eq("user_id", userId)
    .gte("started_at", fromIso)
    .order("started_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as { id: string; name: string; status: string; started_at: string; finalized_at: string | null }[];
}

export interface SessionDetail extends SessionListRow {
  notes: string | null;
  training_day_id: string | null;
  plan_version_id: string | null;
  scheduled_date: string | null;
  aborted_by_user: boolean;
  paused_at: string | null;
  checkin_effort: number | null;
  checkin_energy: number | null;
  checkin_discomfort: string | null;
  checkin_at: string | null;
  exercises: {
    id: string;
    exercise_id: string;
    planned_exercise_id: string | null;
    skipped: boolean;
    superset_group: string | null;
    notes: string | null;
    position: number;
    plan_snapshot: { sets: number; repMin: number; repMax: number; targetRir: number | null; restSeconds: number } | null;
    sets: { id: string; set_type: string; weight_kg: number | null; reps: number | null; rir: number | null; duration_seconds: number | null; completed_at: string | null; position: number }[];
  }[];
  records: { exercise_id: string; record_type: string; value: number; weight_kg: number | null; reps: number | null }[];
  recommendations: { exercise_id: string; kind: string; reason: string; targets: { weightKg: number | null; reps: number }[]; status: string }[];
}

export async function getSessionDetail(db: Db, userId: string, id: string): Promise<SessionDetail | null> {
  const { data, error } = await db
    .from("workout_sessions")
    .select(
      "id, name, status, is_spontaneous, started_at, finished_at, completion_ratio, finalized_at, paused_seconds, paused_at, checkin_effort, checkin_energy, checkin_discomfort, checkin_at, notes, training_day_id, plan_version_id, scheduled_date, aborted_by_user, workout_exercises(id, exercise_id, planned_exercise_id, skipped, superset_group, notes, position, plan_snapshot, deleted_at, workout_sets(id, set_type, weight_kg, reps, rir, duration_seconds, completed_at, position, deleted_at))",
    )
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  type Ex = SessionDetail["exercises"][number] & { deleted_at: string | null; workout_sets: (SessionDetail["exercises"][number]["sets"][number] & { deleted_at: string | null })[] };
  const exercises = ((data.workout_exercises ?? []) as Ex[])
    .filter((e) => !e.deleted_at)
    .sort((a, b) => a.position - b.position)
    .map(({ workout_sets, ...e }) => ({
      ...e,
      sets: workout_sets
        .filter((s) => !s.deleted_at)
        .sort((a, b) => a.position - b.position)
        .map((s) => ({ ...s, weight_kg: s.weight_kg === null ? null : Number(s.weight_kg), rir: s.rir === null ? null : Number(s.rir) })),
    }));
  const setIds = exercises.flatMap((e) => e.sets.map((s) => s.id));
  const [records, recs] = await Promise.all([
    setIds.length
      ? db.from("personal_records").select("exercise_id, record_type, value, weight_kg, reps").eq("user_id", userId).in("workout_set_id", setIds)
      : Promise.resolve({ data: [], error: null }),
    db.from("progression_recommendations").select("exercise_id, kind, reason, targets, status").eq("user_id", userId).eq("source_session_id", id),
  ]);
  if (records.error) throw records.error;
  if (recs.error) throw recs.error;
  return {
    ...(data as unknown as SessionListRow & Pick<SessionDetail, "notes" | "training_day_id" | "plan_version_id" | "scheduled_date" | "aborted_by_user" | "paused_at" | "checkin_effort" | "checkin_energy" | "checkin_discomfort" | "checkin_at">),
    completion_ratio: data.completion_ratio === null ? null : Number(data.completion_ratio),
    exercises,
    records: (records.data ?? []).map((r) => ({ ...r, value: Number(r.value), weight_kg: r.weight_kg === null ? null : Number(r.weight_kg) })),
    recommendations: (recs.data ?? []) as SessionDetail["recommendations"],
  };
}

/** Wandelt die Server-Darstellung in das Format des Workout-Modells (Korrektur, Fortsetzen). */
export function toStoredSession(s: SessionDetail): Omit<StoredSession, "startedAt" | "finishedAt"> {
  return {
    id: s.id,
    name: s.name,
    planVersionId: s.plan_version_id,
    trainingDayId: s.training_day_id,
    isSpontaneous: s.is_spontaneous,
    scheduledDate: s.scheduled_date,
    abortedByUser: s.aborted_by_user,
    notes: s.notes,
    pausedSeconds: s.paused_seconds ?? 0,
    pausedAt: s.paused_at,
    exercises: s.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exercise_id,
      plannedExerciseId: e.planned_exercise_id,
      plan: e.plan_snapshot,
      skipped: e.skipped,
      notes: e.notes,
      supersetGroup: e.superset_group,
      sets: e.sets.map((x) => ({
        id: x.id,
        type: x.set_type as SetType,
        weightKg: x.weight_kg,
        reps: x.reps,
        rir: x.rir,
        durationSeconds: x.duration_seconds,
        completedAt: x.completed_at,
      })),
    })),
  };
}

export interface OpenSession {
  id: string;
  name: string;
  startedAt: string;
  updatedAt: string;
}

/** Begonnene, aber nicht beendete Trainings auf dem Server (z. B. von einem anderen Gerät). */
async function getOpenSessionsUncached(db: Db, userId: string): Promise<OpenSession[]> {
  const { data, error } = await db
    .from("workout_sessions")
    .select("id, name, started_at, client_updated_at")
    .eq("user_id", userId)
    .not("started_at", "is", null)
    .is("finished_at", null)
    .order("started_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, startedAt: r.started_at as string, updatedAt: (r.client_updated_at ?? r.started_at) as string }));
}

/**
 * Letzte vergleichbare, ausgewertete Einheit vor dieser: gleicher Trainingstag, sonst gleicher Name
 * (Planversionen erzeugen neue Tages-IDs, der Name bleibt meist gleich).
 */
export async function getPreviousComparableId(
  db: Db,
  userId: string,
  s: { id: string; training_day_id: string | null; name: string; started_at: string | null },
): Promise<string | null> {
  if (!s.started_at) return null;
  const base = () =>
    db
      .from("workout_sessions")
      .select("id")
      .eq("user_id", userId)
      .neq("id", s.id)
      .not("finalized_at", "is", null)
      .lt("started_at", s.started_at as string)
      .order("started_at", { ascending: false })
      .limit(1);
  if (s.training_day_id) {
    const { data } = await base().eq("training_day_id", s.training_day_id);
    if (data?.[0]) return data[0].id;
  }
  const { data } = await base().eq("name", s.name);
  return data?.[0]?.id ?? null;
}

/** Zeitraum für die Entlastungsbewertung. */
const FATIGUE_WINDOW_DAYS = 42;

/**
 * Entlastungsempfehlung aus den abgeschlossenen Einheiten der letzten sechs Wochen (nur Leistungsdaten + Check-in).
 * Während einer Entlastungswoche gibt es keine Empfehlung; danach zählen nur Einheiten nach ihrem Ende
 * (die Leistung vor der Entlastung ist mit ihr beantwortet).
 */
export async function getFatigueAssessment(db: Db, userId: string, today: string, timeZone: string): Promise<FatigueAssessment> {
  const deload = await getDeloadState(db, userId, today);
  if (deload.active) return { recommendDeload: false, decliningExercises: [], reason: "Die Entlastungswoche läuft." };
  const windowStart = Date.now() - FATIGUE_WINDOW_DAYS * 86_400_000;
  const afterDeload = deload.lastEndedOn ? Date.parse(startOfDayInZone(addDays(deload.lastEndedOn, 1), timeZone)) : 0;
  const since = new Date(Math.max(windowStart, afterDeload)).toISOString();
  const [ex, checkins] = await Promise.all([
    db
      .from("workout_exercises")
      .select("exercise_id, workout_sessions!inner(started_at, finalized_at, status, is_deload), workout_sets(set_type, weight_kg, reps, rir, duration_seconds, completed_at, deleted_at)")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .not("workout_sessions.finalized_at", "is", null)
      .eq("workout_sessions.is_deload", false)
      .gte("workout_sessions.started_at", since)
      .limit(2000),
    db.from("workout_sessions").select("checkin_energy").eq("user_id", userId).not("finalized_at", "is", null).order("started_at", { ascending: false }).limit(2),
  ]);
  if (ex.error) throw ex.error;
  type Row = { exercise_id: string; workout_sessions: { started_at: string }; workout_sets: HistoryRow["workout_sets"] };
  const rows: FatigueSessionInput[] = ((ex.data ?? []) as unknown as Row[]).map((r) => ({
    date: r.workout_sessions.started_at,
    exerciseId: r.exercise_id,
    sets: r.workout_sets
      .filter((s) => !s.deleted_at && (s.reps ?? 0) > 0 && isDoneWorkingSet({ type: s.set_type, reps: s.reps, durationSeconds: s.duration_seconds, completedAt: s.completed_at }))
      .map((s) => ({ weightKg: s.weight_kg === null ? 0 : Number(s.weight_kg), reps: s.reps ?? 0, rir: s.rir === null ? null : Number(s.rir) })),
  }));
  const energies = (checkins.data ?? []).map((c) => (c.checkin_energy === null ? null : Number(c.checkin_energy)));
  return fatigueFromHistory(rows, energies);
}

export interface DeloadWeekRow {
  id: string;
  startsOn: string;
  endsOn: string;
}

/** Laufende Entlastungswoche (gilt heute) und Ende der letzten abgeschlossenen. */
async function getDeloadStateUncached(db: Db, userId: string, today: string): Promise<{ active: DeloadWeekRow | null; lastEndedOn: string | null }> {
  const { data, error } = await db
    .from("deload_weeks")
    .select("id, starts_on, ends_on")
    .eq("user_id", userId)
    .lte("starts_on", today)
    .order("starts_on", { ascending: false })
    .limit(2);
  if (error) throw error;
  const rows: DeloadWeekRow[] = (data ?? []).map((r) => ({ id: r.id, startsOn: r.starts_on, endsOn: r.ends_on }));
  const active = activeDeload(rows, today);
  const ended = rows.filter((r) => r.endsOn < today).map((r) => r.endsOn).sort();
  return { active, lastEndedOn: ended.at(-1) ?? null };
}
export const getDeloadState = cache(getDeloadStateUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getTrainingContext = cache(getTrainingContextUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getExercisePrefs = cache(getExercisePrefsUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getOpenSessions = cache(getOpenSessionsUncached);
