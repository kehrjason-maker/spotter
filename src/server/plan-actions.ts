"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import type { Equipment, Joint } from "@/lib/domain/exercises/types";
import type { PriorityGroup } from "@/lib/domain/muscles";
import { buildManualPlan, MANUAL_LIMITS, type ManualContext } from "@/lib/domain/training/manual";
import { TRAINING_ENGINE_VERSION } from "@/lib/domain/training/generator";
import type { PlanIssue } from "@/lib/domain/training/types";
import { requireUser } from "@/server/auth";

const exerciseSchema = z
  .object({
    exerciseId: z.string().refine((id) => Boolean(getExercise(id)), "Unbekannte Übung"),
    sets: z.number().int().min(1).max(MANUAL_LIMITS.maxSets),
    repMin: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
    repMax: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
    targetRir: z.number().min(0).max(5),
    restSeconds: z.number().int().min(0).max(600),
    warmupSets: z.number().int().min(0).max(4),
  })
  .refine((e) => e.repMax >= e.repMin, "Wiederholungsbereich ungültig");

const planSchema = z.object({
  name: z.string().trim().min(1, "Bitte gib dem Plan einen Namen.").max(80),
  days: z
    .array(
      z.object({
        name: z.string().trim().max(40),
        weekday: z.number().int().min(0).max(6).nullable(),
        exercises: z.array(exerciseSchema).max(MANUAL_LIMITS.maxExercisesPerDay),
      }),
    )
    .min(1, "Mindestens ein Trainingstag.")
    .max(MANUAL_LIMITS.maxDays),
});

export type SavePlanResult = { ok: true } | { ok: false; message: string; issues?: PlanIssue[] };

/** Kontext für die Prüfung aus den gespeicherten Trainingsangaben. */
export async function getManualContext(): Promise<ManualContext> {
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("training_preferences").select("equipment, session_minutes, limitations, excluded_exercise_ids, priorities").eq("user_id", userId).maybeSingle();
  return {
    equipment: (data?.equipment as Equipment[]) ?? [],
    sessionMinutes: data?.session_minutes ?? 60,
    limitations: (data?.limitations as Joint[]) ?? [],
    excludedExerciseIds: data?.excluded_exercise_ids ?? [],
    priorities: (data?.priorities as PriorityGroup[]) ?? [],
  };
}

/**
 * Speichert einen eigenen Plan als neuen aktiven Plan. Der bisherige Plan bleibt
 * mit allen Versionen und verknüpften Trainings erhalten.
 */
export async function saveManualPlan(raw: unknown): Promise<SavePlanResult> {
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { supabase } = await requireUser();
  const ctx = await getManualContext();
  const plan = buildManualPlan(parsed.data.days, ctx);
  const errors = plan.issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, message: "Bitte behebe die markierten Fehler.", issues: errors };

  const { error } = await supabase.rpc("create_training_plan", {
    p_name: parsed.data.name,
    p_source: "manual",
    p_activate: true,
    p_version: {
      split: "custom",
      style: "custom",
      engine_version: TRAINING_ENGINE_VERSION,
      generator_input: null,
      rationale: ["Eigener Plan: Übungen, Sätze und Wiederholungen hast du selbst festgelegt. Dauer und Volumen sind berechnete Schätzungen."],
      volume: plan.volume.filter((v) => v.effectiveSets > 0),
      issues: plan.issues,
      created_by: "user",
      change_note: "Manuell erstellt",
    },
    p_days: plan.days.map((d) => ({
      name: d.name,
      kind: "custom",
      weekday: d.weekday,
      exercises: d.exercises.map((e) => ({ ...e, targetMuscle: e.targetMuscle ?? null })),
    })),
  });
  if (error) {
    console.error("create_training_plan", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  revalidatePath("/training");
  revalidatePath("/today");
  return { ok: true };
}
