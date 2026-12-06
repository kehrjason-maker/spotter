"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { evaluateWorkout, resolveRecommendation, type EvalExercise } from "@/lib/domain/workout/evaluate";
import { workoutSnapshotSchema } from "@/lib/validation/workout";
import { currentUser } from "@/server/auth";
import { getExerciseHistory, getSessionDetail } from "@/server/workout-queries";

export type SyncResult =
  | { ok: true; result: "ok" | "stale" | "finalized"; finalized: boolean }
  | { ok: false; reason: "auth" | "invalid" | "error"; message?: string };

/**
 * Überträgt den Stand eines Workouts. Ist es beendet, wird es danach serverseitig
 * ausgewertet (Status, Rekorde, Empfehlungen). Mehrfacher Aufruf ist unschädlich.
 */
export async function syncWorkout(snapshot: unknown): Promise<SyncResult> {
  const parsed = workoutSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) return { ok: false, reason: "invalid", message: parsed.error.issues[0]?.message };
  const user = await currentUser();
  if (!user) return { ok: false, reason: "auth" };
  const unknownExercise = parsed.data.exercises.find((e) => !getExercise(e.exerciseId));
  if (unknownExercise) return { ok: false, reason: "invalid", message: "Unbekannte Übung" };

  const { data, error } = await user.supabase.rpc("sync_workout", { p: parsed.data });
  if (error) {
    console.error("sync_workout", error.message);
    return { ok: false, reason: "error" };
  }
  const result = data as "ok" | "stale" | "finalized";
  let finalized = result === "finalized";
  if (result === "ok" && parsed.data.finishedAt) {
    finalized = await finalizeSession(user.supabase, user.userId, parsed.data.id);
    revalidatePath("/today");
    revalidatePath("/training");
  }
  return { ok: true, result, finalized };
}

type Db = NonNullable<Awaited<ReturnType<typeof currentUser>>>["supabase"];

async function finalizeSession(db: Db, userId: string, sessionId: string): Promise<boolean> {
  const s = await getSessionDetail(db, userId, sessionId);
  if (!s || !s.started_at || !s.finished_at) return false;
  if (s.finalized_at) return true;

  // Geplante Sätze aus dem Plan des Tages (entfernte Übungen senken den Erfüllungsgrad).
  let planned: { plannedExerciseId: string; sets: number }[] = [];
  if (!s.is_spontaneous && s.training_day_id) {
    const { data } = await db.from("planned_exercises").select("id, sets").eq("training_day_id", s.training_day_id);
    planned = (data ?? []).map((p) => ({ plannedExerciseId: p.id, sets: p.sets }));
  }
  if (!s.is_spontaneous && !planned.length) {
    planned = s.exercises.filter((e) => e.planned_exercise_id && e.plan_snapshot).map((e) => ({ plannedExerciseId: e.planned_exercise_id as string, sets: e.plan_snapshot!.sets }));
  }

  const exerciseIds = [...new Set(s.exercises.map((e) => e.exercise_id))];
  const history = await getExerciseHistory(db, userId, exerciseIds, { maxSessions: 200, excludeSessionId: sessionId });
  const exercises: EvalExercise[] = s.exercises.map((e) => ({
    exerciseId: e.exercise_id,
    plannedExerciseId: e.planned_exercise_id,
    plan: e.plan_snapshot,
    incrementKg: getExercise(e.exercise_id)?.loadIncrementKg ?? 2.5,
    sets: e.sets.map((x) => ({ id: x.id, type: x.set_type as "warmup" | "working" | "drop", weightKg: x.weight_kg, reps: x.reps, rir: x.rir, completedAt: x.completed_at })),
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
  });
  const status = result.status.status;

  // Auswertung beanspruchen (verhindert doppelte Rekorde bei parallelen Aufrufen).
  const { data: claimed, error: claimErr } = await db
    .from("workout_sessions")
    .update({ status, completion_ratio: result.status.completionRatio, finalized_at: new Date().toISOString() })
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
  for (const rec of openRecs ?? []) {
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
    if (result.recommendations.length) {
      const { error } = await db.from("progression_recommendations").insert(
        result.recommendations.map((r) => ({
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
  return { ok: !error };
}

/** Letzte Leistung einer Übung (für Ersetzen/Hinzufügen während des Trainings). */
export async function getLastPerformance(exerciseId: string): Promise<{ weightKg: number | null; reps: number }[]> {
  if (!getExercise(exerciseId)) return [];
  const user = await currentUser();
  if (!user) return [];
  const h = await getExerciseHistory(user.supabase, user.userId, [exerciseId], { maxSessions: 1 });
  return (h.get(exerciseId)?.[0]?.rawSets ?? []).map((s) => ({ weightKg: s.weightKg, reps: s.reps }));
}
