"use server";

import { reportServerError } from "@/server/telemetry";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise, loadModeOf } from "@/lib/domain/exercises/catalog";
import { isCustomId } from "@/lib/domain/exercises/custom";
import { unknownExerciseIds, withCustomExercises } from "@/server/custom-exercises";
import { evaluateWorkout, resolveRecommendation, type EvalExercise } from "@/lib/domain/workout/evaluate";
import { workoutForResume, type Workout } from "@/lib/domain/workout/session";
import type { SetType } from "@/lib/domain/workout/sets";
import { workoutSnapshotSchema } from "@/lib/validation/workout";
import { currentUser } from "@/server/auth";
import { getProfile } from "@/server/queries";
import { todayInZone } from "@/lib/dates";
import { deloadSets } from "@/lib/domain/training/deload";
import {
  backgroundFrom,
  getBestE1rm,
  getExerciseHistory,
  getExercisePrefs,
  getOpenRecommendations,
  getOpenSessions,
  getSessionDetail,
  getTrainingContext,
  toStoredSession,
  WORKOUT_HISTORY_SESSIONS,
  type ExerciseBackground,
  type OpenSession,
} from "@/server/workout-queries";

export type SyncResult =
  | { ok: true; result: "ok" | "stale" | "finalized" | "conflict"; finalized: boolean }
  | { ok: false; reason: "auth" | "wrong_user" | "invalid" | "error"; message?: string };

/**
 * Überträgt den Stand eines Workouts. Ist es beendet, wird es danach serverseitig
 * ausgewertet (Status, Rekorde, Empfehlungen). Mehrfacher Aufruf ist unschädlich.
 */
export async function syncWorkout(snapshot: unknown, expectedUserId?: string | null, baseUpdatedAt?: string | null): Promise<SyncResult> {
  const parsed = workoutSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message };
  const user = await currentUser();
  if (!user) return { ok: false, reason: "auth" };
  // Lokale Daten gehören einem bestimmten Konto: nie unter einem anderen angemeldeten Konto speichern.
  if (expectedUserId && expectedUserId !== user.userId) return { ok: false, reason: "wrong_user" };
  if ((await unknownExerciseIds(user.supabase, parsed.data.exercises.map((e) => e.exerciseId))).length)
    return { ok: false, reason: "invalid", message: "Unbekannte Übung" };

  // Konflikterkennung: Hat seit dem letzten bestätigten Stand dieses Geräts ein anderes Gerät
  // gespeichert, wird nicht überschrieben – der Nutzer entscheidet, welcher Stand gilt.
  if (baseUpdatedAt && !Number.isNaN(Date.parse(baseUpdatedAt))) {
    const { data: cur } = await user.supabase
      .from("workout_sessions")
      .select("client_updated_at, finalized_at")
      .eq("id", parsed.data.id)
      .eq("user_id", user.userId)
      .maybeSingle();
    if (cur?.finalized_at) return { ok: true, result: "finalized", finalized: true };
    if (cur && Date.parse(cur.client_updated_at) > Date.parse(baseUpdatedAt)) return { ok: true, result: "conflict", finalized: false };
  }

  const { data, error } = await user.supabase.rpc("sync_workout", { p: parsed.data });
  if (error) {
    await reportServerError(parsed.data.finishedAt ? "workout_finish" : "workout_sync", error.code ?? "rpc", error.message);
    return { ok: false, reason: "error" };
  }
  const result = data as "ok" | "stale" | "finalized";
  let finalized = result === "finalized";
  if (result === "ok" && parsed.data.finishedAt) {
    finalized = await withCustomExercises(user.supabase, user.userId, () => finalizeSession(user.supabase, user.userId, parsed.data.id));
    if (!finalized) await reportServerError("workout_finalize", "finalize_failed", "Auswertung nach Abschluss fehlgeschlagen (Training gespeichert, wird erneut versucht)");
    revalidatePath("/training");
  }
  return { ok: true, result, finalized };
}

type Db = NonNullable<Awaited<ReturnType<typeof currentUser>>>["supabase"];

async function finalizeSession(db: Db, userId: string, sessionId: string): Promise<boolean> {
  const s = await getSessionDetail(db, userId, sessionId);
  if (!s || !s.started_at || !s.finished_at) return false;
  if (s.finalized_at) return true;

  // Lag das Training in einer Entlastungswoche (Kalendertag in der Zeitzone des Profils)?
  const profile = await getProfile(db, userId);
  const sessionDate = todayInZone(profile?.timezone ?? "Europe/Berlin", new Date(s.started_at));
  const { data: deloadRows } = await db.from("deload_weeks").select("id").eq("user_id", userId).lte("starts_on", sessionDate).gte("ends_on", sessionDate).limit(1);
  const isDeload = Boolean(deloadRows?.length);

  // Geplante Sätze aus dem Plan des Tages (entfernte Übungen senken den Erfüllungsgrad); in der Entlastungswoche halbiert.
  let planned: { plannedExerciseId: string; sets: number }[] = [];
  if (!s.is_spontaneous && s.training_day_id) {
    const { data } = await db.from("planned_exercises").select("id, sets").eq("training_day_id", s.training_day_id);
    planned = (data ?? []).map((p) => ({ plannedExerciseId: p.id, sets: isDeload ? deloadSets(p.sets) : p.sets }));
  }
  if (!s.is_spontaneous && !planned.length) {
    planned = s.exercises.filter((e) => e.planned_exercise_id && e.plan_snapshot).map((e) => ({ plannedExerciseId: e.planned_exercise_id as string, sets: e.plan_snapshot!.sets }));
  }

  const exerciseIds = [...new Set(s.exercises.map((e) => e.exercise_id))];
  const [allHistory, prefs] = await Promise.all([
    getExerciseHistory(db, userId, exerciseIds, { maxSessions: 200, excludeSessionId: sessionId }),
    getExercisePrefs(db, userId),
  ]);
  // Nur frühere Einheiten zählen (wichtig, wenn ein älteres Training korrigiert wird).
  const startedAt = s.started_at;
  const history = new Map([...allHistory].map(([k, v]) => [k, v.filter((h) => h.date < startedAt)]));
  const hasNewer = new Set([...allHistory].filter(([, v]) => v.some((h) => h.date > startedAt)).map(([k]) => k));
  const exercises: EvalExercise[] = s.exercises.map((e) => ({
    exerciseId: e.exercise_id,
    plannedExerciseId: e.planned_exercise_id,
    plan: e.plan_snapshot,
    incrementKg: prefs[e.exercise_id]?.incrementKg ?? getExercise(e.exercise_id)?.loadIncrementKg ?? 2.5,
    loadMode: loadModeOf(e.exercise_id),
    sets: e.sets.map((x) => ({
      id: x.id,
      type: x.set_type as SetType,
      weightKg: x.weight_kg,
      reps: x.reps,
      rir: x.rir,
      durationSeconds: x.duration_seconds,
      completedAt: x.completed_at,
    })),
  }));
  const { data: abortedRow } = await db.from("workout_sessions").select("aborted_by_user").eq("id", sessionId).single();
  const result = evaluateWorkout({
    isSpontaneous: s.is_spontaneous,
    startedAt: s.started_at,
    finishedAt: s.finished_at,
    abortedByUser: Boolean(abortedRow?.aborted_by_user),
    planned,
    exercises,
    history: Object.fromEntries(history),
    isDeload,
  });
  const status = result.status.status;

  // Auswertung beanspruchen (verhindert doppelte Rekorde bei parallelen Aufrufen).
  const { data: claimed, error: claimErr } = await db
    .from("workout_sessions")
    .update({ status, completion_ratio: result.status.completionRatio, finalized_at: new Date().toISOString(), is_deload: isDeload })
    .eq("id", sessionId)
    .is("finalized_at", null)
    .select("id");
  if (claimErr) throw claimErr;
  if (!claimed?.length) return true;

  // Offene Empfehlungen auflösen: befolgt oder überschrieben?
  const { data: openRecs } = await db
    .from("progression_recommendations")
    .select("id, exercise_id, targets")
    .eq("user_id", userId)
    .eq("status", "open")
    .in("exercise_id", exerciseIds);
  const now = new Date().toISOString();
  // In der Entlastungswoche ruhen offene Empfehlungen (leichteres Gewicht ist dort kein „Überschreiben“).
  for (const rec of isDeload ? [] : (openRecs ?? [])) {
    if (hasNewer.has(rec.exercise_id)) continue;
    const sets = exercises.filter((e) => e.exerciseId === rec.exercise_id).flatMap((e) => e.sets);
    const r = resolveRecommendation(rec.targets as { weightKg: number | null; reps: number }[], sets);
    if (r) await db.from("progression_recommendations").update({ status: r.status, override: r.override, resolved_at: now }).eq("id", rec.id);
  }

  if (status !== "aborted") {
    if (result.records.length) {
      const { error } = await db.from("personal_records").insert(
        result.records.map((r) => ({
          user_id: userId,
          exercise_id: r.exerciseId,
          record_type: r.type,
          value: r.value,
          weight_kg: r.weightKg || null,
          reps: r.reps,
          workout_set_id: r.setId,
          achieved_at: s.finished_at,
        })),
      );
      if (error) console.error("personal_records", error.message);
    }
    // Empfehlungen nur, wenn es keine neuere Einheit der Übung gibt (sonst wären sie veraltet).
    const recommendations = result.recommendations.filter((r) => !hasNewer.has(r.exerciseId));
    if (recommendations.length) {
      const { error } = await db.from("progression_recommendations").insert(
        recommendations.map((r) => ({
          user_id: userId,
          exercise_id: r.exerciseId,
          planned_exercise_id: r.plannedExerciseId,
          kind: r.recommendation.kind,
          targets: r.recommendation.targets,
          reason: r.recommendation.reason,
          confidence: r.recommendation.confidence,
          flags: r.recommendation.flags,
          engine_version: r.recommendation.engineVersion,
          source_session_id: sessionId,
        })),
      );
      if (error) console.error("progression_recommendations", error.message);
    }
  }
  return true;
}

/** Verwirft ein noch nicht ausgewertetes Workout vollständig (vom Nutzer bestätigt). */
export async function discardWorkout(id: string): Promise<{ ok: boolean }> {
  if (!z.uuid().safeParse(id).success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  const { error } = await user.supabase.from("workout_sessions").delete().eq("id", id).eq("user_id", user.userId).is("finalized_at", null);
  if (!error) {
    revalidatePath("/training");
  }
  return { ok: !error };
}

/**
 * Lädt ein begonnenes, nicht beendetes Training vom Server zum Fortsetzen auf diesem Gerät,
 * inklusive aktueller Vorwerte und offener Empfehlungen.
 */
export async function loadWorkoutForResume(id: string): Promise<{ ok: true; workout: Workout } | { ok: false; message: string }> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Training nicht gefunden." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { supabase: db, userId } = user;
  const [s, meta] = await Promise.all([
    getSessionDetail(db, userId, id),
    db.from("workout_sessions").select("client_updated_at").eq("id", id).eq("user_id", userId).maybeSingle(),
  ]);
  if (!s || !s.started_at) return { ok: false, message: "Training nicht gefunden." };
  if (s.finished_at) return { ok: false, message: "Dieses Training wurde bereits beendet." };
  const ids = [...new Set(s.exercises.map((e) => e.exercise_id))];
  const [history, recs, context, best] = await Promise.all([
    getExerciseHistory(db, userId, ids, { maxSessions: WORKOUT_HISTORY_SESSIONS, excludeSessionId: id }),
    getOpenRecommendations(db, userId, ids),
    getTrainingContext(db, userId),
    getBestE1rm(db, userId, ids),
  ]);
  const background = new Map(ids.map((x) => [x, backgroundFrom(history.get(x), best.get(x) ?? null)]));
  const workout = workoutForResume(
    { ...toStoredSession(s), startedAt: s.started_at },
    { updatedAt: meta.data?.client_updated_at ?? s.started_at, previous: new Map([...background].map(([k, v]) => [k, v.previous])), background, recommendations: recs, context },
  );
  return { ok: true, workout };
}

/** Letzte Leistung, kompakte Historie und Rekord einer Übung (für Ersetzen/Hinzufügen während des Trainings). */
export async function getLastPerformance(exerciseId: string): Promise<ExerciseBackground> {
  const empty: ExerciseBackground = { previous: [], previousDate: null, history: [], bestE1rm: null };
  if (!getExercise(exerciseId) && !isCustomId(exerciseId)) return empty;
  const user = await currentUser();
  if (!user) return empty;
  const [h, best] = await Promise.all([
    getExerciseHistory(user.supabase, user.userId, [exerciseId], { maxSessions: WORKOUT_HISTORY_SESSIONS }),
    getBestE1rm(user.supabase, user.userId, [exerciseId]),
  ]);
  return backgroundFrom(h.get(exerciseId), best.get(exerciseId) ?? null);
}

/** Entfernt die Auswertung eines Trainings (Rekorde, eigene offene Empfehlungen) vor einer Neuauswertung oder Löschung. */
async function clearEvaluation(db: Db, userId: string, sessionId: string) {
  const { data: ex } = await db.from("workout_exercises").select("id").eq("session_id", sessionId).eq("user_id", userId);
  const exIds = (ex ?? []).map((e) => e.id);
  if (exIds.length) {
    const { data: sets } = await db.from("workout_sets").select("id").in("workout_exercise_id", exIds);
    const setIds = (sets ?? []).map((x) => x.id);
    if (setIds.length) await db.from("personal_records").delete().eq("user_id", userId).in("workout_set_id", setIds);
  }
  await db.from("progression_recommendations").delete().eq("user_id", userId).eq("source_session_id", sessionId).eq("status", "open");
}

/**
 * Speichert die Korrektur eines bereits ausgewerteten Trainings und wertet es neu aus.
 * Nur online möglich (der Nutzer bekommt sonst eine klare Meldung).
 */
export async function saveEditedWorkout(snapshot: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = workoutSnapshotSchema.safeParse(snapshot);
  if (!parsed.success || !parsed.data.finishedAt) return { ok: false, message: "Die Änderungen sind ungültig." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { supabase: db, userId } = user;
  if ((await unknownExerciseIds(db, parsed.data.exercises.map((e) => e.exerciseId))).length) return { ok: false, message: "Unbekannte Übung." };
  const id = parsed.data.id;

  const { data: existing } = await db.from("workout_sessions").select("finalized_at").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!existing) return { ok: false, message: "Training nicht gefunden." };

  await clearEvaluation(db, userId, id);
  const { error: reopenErr } = await db.from("workout_sessions").update({ finalized_at: null }).eq("id", id).eq("user_id", userId);
  if (reopenErr) return { ok: false, message: "Speichern fehlgeschlagen." };
  const { data, error } = await db.rpc("sync_workout", { p: parsed.data });
  // Auch bei Fehlschlag neu auswerten, damit das Training nicht offen bleibt.
  await withCustomExercises(db, userId, () => finalizeSession(db, userId, id));
  revalidatePath("/training");
  if (error || data !== "ok") return { ok: false, message: "Speichern fehlgeschlagen. Der vorherige Stand wurde beibehalten." };
  return { ok: true };
}

/** Löscht ein gespeichertes Training samt Auswertung (vom Nutzer bestätigt). */
export async function deleteWorkout(id: string): Promise<{ ok: boolean }> {
  if (!z.uuid().safeParse(id).success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  await clearEvaluation(user.supabase, user.userId, id);
  const { error } = await user.supabase.from("workout_sessions").delete().eq("id", id).eq("user_id", user.userId);
  revalidatePath("/training");
  return { ok: !error };
}

const prefSchema = z.object({
  exerciseId: z.string().min(1).max(80),
  restSeconds: z.number().int().min(0).max(900).nullable(),
  note: z.string().trim().max(500).nullable(),
  incrementKg: z.number().positive().max(50).nullable().optional(),
});

/** Eigene Standardpause und dauerhafte Notiz je Übung (gilt für alle künftigen Trainings). */
export async function saveExercisePref(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = prefSchema.safeParse(input);
  if (!parsed.success || (!getExercise(parsed.data.exerciseId) && !isCustomId(parsed.data.exerciseId))) return { ok: false, message: "Ungültige Angabe." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { exerciseId, restSeconds, note, incrementKg } = parsed.data;
  const { error } = await user.supabase
    .from("exercise_preferences")
    .upsert(
      { user_id: user.userId, exercise_id: exerciseId, rest_seconds: restSeconds, note: note || null, ...(incrementKg !== undefined ? { increment_kg: incrementKg } : {}) },
      { onConflict: "user_id,exercise_id" },
    );
  if (error) return { ok: false, message: "Speichern fehlgeschlagen." };
  return { ok: true };
}

const pinSchema = z.object({ exerciseId: z.string().min(1).max(80), pinned: z.boolean() });

/** Übung in der Kraftanalyse (Fortschritt → Kraft) anpinnen oder lösen; gilt auf allen Geräten. */
export async function setExercisePinned(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = pinSchema.safeParse(input);
  if (!parsed.success || (!getExercise(parsed.data.exerciseId) && !isCustomId(parsed.data.exerciseId))) return { ok: false, message: "Ungültige Angabe." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { exerciseId, pinned } = parsed.data;
  const { error } = await user.supabase
    .from("exercise_preferences")
    .upsert({ user_id: user.userId, exercise_id: exerciseId, pinned_at: pinned ? new Date().toISOString() : null }, { onConflict: "user_id,exercise_id" });
  if (error) return { ok: false, message: "Speichern fehlgeschlagen. Bitte erneut versuchen." };
  revalidatePath("/progress");
  return { ok: true };
}

const checkinSchema = z.object({
  sessionId: z.uuid(),
  effort: z.number().int().min(1).max(10),
  energy: z.number().int().min(1).max(5),
  discomfort: z.string().trim().max(500).nullable(),
});

/** Check-in nach dem Training: eigene Einschätzung, ändert keine Trainingswerte. */
export async function saveCheckin(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = checkinSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Bitte Anstrengung und Energie auswählen." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { sessionId, effort, energy, discomfort } = parsed.data;
  const { data, error } = await user.supabase
    .from("workout_sessions")
    .update({ checkin_effort: effort, checkin_energy: energy, checkin_discomfort: discomfort || null, checkin_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("user_id", user.userId)
    .not("finished_at", "is", null)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Speichern fehlgeschlagen." };
  revalidatePath(`/training/history/${sessionId}`);
  return { ok: true };
}

/** Nicht beendete Trainings des Nutzers (z. B. auf einem anderen Gerät begonnen), für „Hier fortsetzen“ auf /workout. */
export async function openSessionsForResume(): Promise<OpenSession[]> {
  const user = await currentUser();
  if (!user) return [];
  try {
    return await getOpenSessions(user.supabase, user.userId);
  } catch {
    return [];
  }
}
