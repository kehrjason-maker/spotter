"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import type { Equipment, Joint } from "@/lib/domain/exercises/types";
import type { PriorityGroup } from "@/lib/domain/muscles";
import { buildManualPlan, MANUAL_LIMITS, type ManualContext } from "@/lib/domain/training/manual";
import { TRAINING_ENGINE_VERSION } from "@/lib/domain/training/generator";
import type { PlanIssue } from "@/lib/domain/training/types";
import { applyPlanChanges } from "@/lib/domain/training/adopt";
import { requireUser } from "@/server/auth";
import { withCustomExercises } from "@/server/custom-exercises";
import { getAdoptContext, toPlanDayExercise } from "@/server/plan-adopt";
import { getSessionDetail } from "@/server/workout-queries";

const exerciseSchema = z
  .object({
    exerciseId: z.string().refine((id) => Boolean(getExercise(id)), "Unbekannte Übung"),
    sets: z.number().int().min(1).max(MANUAL_LIMITS.maxSets),
    repMin: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
    repMax: z.number().int().min(1).max(MANUAL_LIMITS.maxReps),
    targetRir: z.number().min(0).max(5),
    restSeconds: z.number().int().min(0).max(600),
    warmupSets: z.number().int().min(0).max(4),
    supersetGroup: z.string().max(64).nullable().optional(),
  })
  .refine((e) => e.repMax >= e.repMin, "Wiederholungsbereich ungültig");

const planSchema = z.object({
  name: z.string().trim().min(1, "Bitte gib dem Plan einen Namen.").max(80),
  days: z
    .array(
      z.object({
        continuesDayId: z.uuid().nullable().optional(),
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
async function saveManualPlanInner(raw: unknown): Promise<SavePlanResult> {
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
    p_days: plan.days.map((d, i) => ({
      continuesDayId: parsed.data.days[i].continuesDayId ?? null,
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

const adoptSchema = z.object({
  sessionId: z.uuid(),
  keys: z.array(z.string().max(80)).min(1).max(60),
  expectedVersion: z.number().int().min(1),
});

/**
 * Übernimmt ausgewählte Änderungen aus einem Training als neue Version des aktiven Plans.
 * Frühere Versionen und alle Trainings bleiben unverändert; erledigte und verschobene Tage
 * der laufenden Woche gelten für den fortgeführten Tag weiter.
 */
async function adoptWorkoutChangesInner(raw: unknown): Promise<SavePlanResult> {
  const parsed = adoptSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Bitte wähle mindestens eine Änderung." };
  const { supabase, userId } = await requireUser();
  const session = await getSessionDetail(supabase, userId, parsed.data.sessionId);
  const adopt = session ? await getAdoptContext(supabase, userId, session) : null;
  if (!adopt) return { ok: false, message: "Dieses Training gehört nicht mehr zum aktiven Plan." };
  if (adopt.plan.version.version !== parsed.data.expectedVersion) return { ok: false, message: "Dein Plan wurde inzwischen geändert. Bitte lade die Seite neu." };
  const selected = new Set(parsed.data.keys);
  const chosen = adopt.changes.filter((c) => selected.has(c.key));
  if (!chosen.length) return { ok: false, message: "Diese Änderungen sind bereits im Plan." };

  const adopted = applyPlanChanges(adopt.planExercises, adopt.trained, selected, () => crypto.randomUUID());
  const days = adopt.plan.version.training_days.map((d) => ({
    continuesDayId: d.id,
    name: d.name,
    kind: d.kind,
    weekday: d.weekday,
    notes: d.notes ?? null,
    exercises: d.id === adopt.day.id ? adopted : d.planned_exercises.map(toPlanDayExercise),
  }));
  const ctx = await getManualContext();
  const check = buildManualPlan(
    days.map((d) => ({ name: d.name, weekday: d.weekday, exercises: d.exercises.map((e) => ({ ...e, targetRir: e.targetRir ?? 2 })) })),
    ctx,
  );
  const errors = check.issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, message: errors[0].message, issues: errors };

  const { error } = await supabase.rpc("create_plan_version", {
    p_plan_id: adopt.plan.id,
    p_expected_version: parsed.data.expectedVersion,
    p_version: {
      volume: check.volume.filter((v) => v.effectiveSets > 0),
      issues: check.issues,
      change_note: `Aus Training übernommen: ${chosen.map((c) => c.text).join("; ")}`.slice(0, 500),
    },
    p_days: days.map((d) => ({
      ...d,
      exercises: d.exercises.map((e) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        targetRir: e.targetRir,
        restSeconds: e.restSeconds,
        warmupSets: e.warmupSets,
        supersetGroup: e.supersetGroup,
        targetMuscle: e.targetMuscle,
        isPriority: e.isPriority,
        notes: e.notes,
      })),
    })),
  });
  if (error) {
    if (error.message.includes("version_conflict")) return { ok: false, message: "Dein Plan wurde inzwischen geändert. Bitte lade die Seite neu." };
    console.error("create_plan_version", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  revalidatePath("/training");
  revalidatePath("/today");
  revalidatePath(`/training/history/${parsed.data.sessionId}`);
  return { ok: true };
}

export async function saveManualPlan(raw: unknown): ReturnType<typeof saveManualPlanInner> {
  const { supabase, userId } = await requireUser();
  // Eigene Übungen des Nutzers gelten für Prüfung und Berechnung dieser Anfrage.
  return withCustomExercises(supabase, userId, () => saveManualPlanInner(raw));
}

export async function adoptWorkoutChanges(raw: unknown): ReturnType<typeof adoptWorkoutChangesInner> {
  const { supabase, userId } = await requireUser();
  // Eigene Übungen des Nutzers gelten für Prüfung und Berechnung dieser Anfrage.
  return withCustomExercises(supabase, userId, () => adoptWorkoutChangesInner(raw));
}
