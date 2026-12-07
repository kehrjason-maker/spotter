"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { isCustomId } from "@/lib/domain/exercises/custom";
import { MUSCLES } from "@/lib/domain/muscles";
import { GOAL_KINDS, goalBaseline } from "@/lib/domain/progress/goals";
import { currentUser } from "@/server/auth";
import { getExerciseHistory } from "@/server/workout-queries";

const goalSchema = z
  .object({
    kind: z.enum(GOAL_KINDS),
    exerciseId: z.string().min(1).max(80).nullable(),
    muscleId: z.enum(MUSCLES).nullable(),
    targetValue: z.number().positive().max(2000).nullable(),
  })
  .refine((g) => (["exercise_weight", "exercise_reps", "maintain_strength"].includes(g.kind) ? Boolean(g.exerciseId) : true), "Bitte eine Übung wählen.")
  .refine((g) => (g.kind === "maintain_strength" ? true : g.targetValue !== null), "Bitte einen Zielwert angeben.")
  .refine((g) => (g.kind === "muscle_frequency" ? Boolean(g.muscleId) : true), "Bitte eine Muskelgruppe wählen.")
  .refine((g) => (g.kind === "weekly_sessions" || g.kind === "muscle_frequency" ? (g.targetValue ?? 0) <= 7 : true), "Höchstens 7 pro Woche.");

export async function createTrainingGoal(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Angabe." };
  const g = parsed.data;
  if (g.exerciseId && !getExercise(g.exerciseId) && !isCustomId(g.exerciseId)) return { ok: false, message: "Unbekannte Übung." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const needsExercise = g.kind === "exercise_weight" || g.kind === "exercise_reps" || g.kind === "maintain_strength";
  const history = needsExercise && g.exerciseId ? ((await getExerciseHistory(user.supabase, user.userId, [g.exerciseId], { maxSessions: 60 })).get(g.exerciseId) ?? []) : [];
  const baseline = goalBaseline(g.kind, history);
  if (g.kind === "maintain_strength" && baseline === null)
    return { ok: false, message: "Für „Kraft halten“ braucht es mindestens eine Einheit dieser Übung mit Gewicht (bis 15 Wiederholungen)." };
  const { error } = await user.supabase.from("training_goals").insert({
    user_id: user.userId,
    kind: g.kind,
    exercise_id: needsExercise ? g.exerciseId : null,
    muscle_id: g.kind === "muscle_frequency" ? g.muscleId : null,
    target_value: g.targetValue,
    baseline_value: baseline,
  });
  if (error) return { ok: false, message: "Speichern fehlgeschlagen." };
  revalidatePath("/progress");
  return { ok: true };
}

export async function archiveTrainingGoal(id: unknown): Promise<{ ok: boolean }> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  const { error } = await user.supabase.from("training_goals").update({ archived_at: new Date().toISOString() }).eq("id", parsed.data).eq("user_id", user.userId);
  if (!error) revalidatePath("/progress");
  return { ok: !error };
}
