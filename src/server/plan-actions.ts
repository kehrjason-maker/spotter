"use server";

import { availableEquipment } from "@/lib/domain/training/equipment";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getExercise } from "@/lib/domain/exercises/catalog";
import type { Joint } from "@/lib/domain/exercises/types";
import type { PriorityGroup } from "@/lib/domain/muscles";
import { buildManualPlan, MANUAL_LIMITS, type ManualContext } from "@/lib/domain/training/manual";
import { TRAINING_ENGINE_VERSION } from "@/lib/domain/training/generator";
import type { PlanIssue } from "@/lib/domain/training/types";
import { applyPlanChanges } from "@/lib/domain/training/adopt";
import { requireUser } from "@/server/auth";
import { withCustomExercises } from "@/server/custom-exercises";
import { getAdoptContext, toPlanDayExercise } from "@/server/plan-adopt";
import { getSessionDetail } from "@/server/workout-queries";
import { getPlanById } from "@/server/queries";
import { cleanPlanName, copyName, generatedPlanName } from "@/lib/domain/training/plan-info";
import { generateTrainingPlan } from "@/lib/domain/onboarding/setup";
import { planGeneratorSchema } from "@/lib/validation/onboarding";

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
    isPriority: z.boolean().optional(),
    notes: z.string().max(500).nullable().optional(),
    setStyle: z.enum(["straight", "dropset"]).optional(),
    startWeightKg: z.number().min(0).max(1000).nullable().optional(),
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

export type SavePlanResult = { ok: true; planId?: string } | { ok: false; message: string; issues?: PlanIssue[] };

const planIdSchema = z.uuid();

/** Kontext für die Prüfung aus den gespeicherten Trainingsangaben. */
export async function getManualContext(): Promise<ManualContext> {
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("training_preferences").select("location, equipment, session_minutes, limitations, excluded_exercise_ids, priorities").eq("user_id", userId).maybeSingle();
  const eq = availableEquipment(data?.location, data?.equipment);
  return {
    equipment: eq.equipment,
    equipmentAssumed: eq.assumed,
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
async function saveManualPlanInner(raw: unknown, activate: boolean): Promise<SavePlanResult> {
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { supabase } = await requireUser();
  const ctx = await getManualContext();
  const plan = buildManualPlan(parsed.data.days, ctx);
  const errors = plan.issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, message: "Bitte behebe die markierten Fehler.", issues: errors };

  const { data: newId, error } = await supabase.rpc("create_training_plan", {
    p_name: cleanPlanName(parsed.data.name),
    p_source: "manual",
    p_activate: activate,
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
    p_days: toRpcDays(plan, parsed.data.days),
  });
  if (error) {
    console.error("create_training_plan", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  revalidatePlans();
  return { ok: true, planId: newId as string };
}

type ParsedDays = z.infer<typeof planSchema>["days"];

/** Tage für insert_plan_days: berechnete Werte plus vom Nutzer übernommene Felder (Notizen, Satzstil, Startgewicht). */
function toRpcDays(plan: ReturnType<typeof buildManualPlan>, input: ParsedDays) {
  return plan.days.map((d, i) => ({
    continuesDayId: input[i].continuesDayId ?? null,
    name: d.name,
    kind: "custom",
    weekday: d.weekday,
    exercises: d.exercises.map((e, j) => {
      const src = input[i].exercises[j];
      return {
        ...e,
        targetMuscle: e.targetMuscle ?? null,
        notes: src?.notes ?? null,
        setStyle: src?.setStyle ?? "straight",
        startWeightKg: src?.startWeightKg ?? null,
      };
    }),
  }));
}

function revalidatePlans() {
  revalidatePath("/training");
  revalidatePath("/training/plans");
  revalidatePath("/today");
}

const editSchema = planSchema.extend({ planId: z.uuid(), expectedVersion: z.number().int().min(1) });

/**
 * Bestehenden Plan bearbeiten. Technisch entsteht im Hintergrund eine neue Version desselben Plans:
 * abgeschlossene Trainings verweisen weiter auf ihre Version und bleiben unverändert, der Name bleibt
 * (kein „(angepasst)“), der Aktivstatus ändert sich nicht.
 */
async function savePlanEditInner(raw: unknown): Promise<SavePlanResult> {
  const parsed = editSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Ungültige Eingabe." };
  const { supabase, userId } = await requireUser();
  const ctx = await getManualContext();
  const plan = buildManualPlan(parsed.data.days, ctx);
  const errors = plan.issues.filter((i) => i.severity === "error");
  if (errors.length) return { ok: false, message: "Bitte behebe die markierten Fehler.", issues: errors };

  const name = cleanPlanName(parsed.data.name);
  const { data: current } = await supabase.from("training_plans").select("name").eq("id", parsed.data.planId).eq("user_id", userId).maybeSingle();
  if (!current) return { ok: false, message: "Dieser Plan existiert nicht mehr." };
  const { error } = await supabase.rpc("create_plan_version", {
    p_plan_id: parsed.data.planId,
    p_expected_version: parsed.data.expectedVersion,
    p_version: { volume: plan.volume.filter((v) => v.effectiveSets > 0), issues: plan.issues, change_note: "Im Editor bearbeitet" },
    p_days: toRpcDays(plan, parsed.data.days),
  });
  if (error) {
    if (error.message.includes("version_conflict")) return { ok: false, message: "Dieser Plan wurde inzwischen an anderer Stelle geändert. Bitte lade die Seite neu." };
    console.error("create_plan_version", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  if (name !== current.name) await supabase.from("training_plans").update({ name }).eq("id", parsed.data.planId).eq("user_id", userId);
  revalidatePlans();
  return { ok: true, planId: parsed.data.planId };
}

export async function savePlanEdit(raw: unknown): ReturnType<typeof savePlanEditInner> {
  const { supabase, userId } = await requireUser();
  return withCustomExercises(supabase, userId, () => savePlanEditInner(raw));
}

/** Plan umbenennen (ändert nur den Namen, keine Version). */
export async function renamePlan(rawId: unknown, rawName: unknown): Promise<{ ok: boolean; message?: string }> {
  const id = planIdSchema.safeParse(rawId);
  const name = z.string().trim().min(1, "Bitte gib einen Namen ein.").max(80, "Höchstens 80 Zeichen.").safeParse(rawName);
  if (!id.success) return { ok: false, message: "Unbekannter Plan." };
  if (!name.success) return { ok: false, message: name.error.issues[0]?.message };
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase.from("training_plans").update({ name: name.data }).eq("id", id.data).eq("user_id", userId).select("id");
  if (error || !data?.length) return { ok: false, message: "Umbenennen fehlgeschlagen." };
  revalidatePlans();
  revalidatePath(`/training/plans/${id.data}`);
  return { ok: true };
}

/** Archivieren blendet einen gespeicherten Plan aus der Liste aus; der aktive Plan kann nicht archiviert werden. Nichts wird gelöscht. */
export async function setPlanArchived(rawId: unknown, archived: boolean): Promise<{ ok: boolean; message?: string }> {
  const id = planIdSchema.safeParse(rawId);
  if (!id.success) return { ok: false, message: "Unbekannter Plan." };
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase
    .from("training_plans")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id.data)
    .eq("user_id", userId)
    .eq("is_active", false)
    .select("id");
  if (error || !data?.length) return { ok: false, message: archived ? "Der aktive Plan kann nicht archiviert werden." : "Wiederherstellen fehlgeschlagen." };
  revalidatePlans();
  revalidatePath(`/training/plans/${id.data}`);
  return { ok: true };
}

/**
 * Löscht einen gespeicherten, nicht aktiven Plan samt Versionen und Tagen. Abgeschlossene Trainings
 * bleiben vollständig im Verlauf (Verweise auf den Plan werden in der Datenbank auf null gesetzt).
 */
export async function deletePlan(rawId: unknown): Promise<{ ok: boolean; message?: string }> {
  const id = planIdSchema.safeParse(rawId);
  if (!id.success) return { ok: false, message: "Unbekannter Plan." };
  const { supabase, userId } = await requireUser();
  const { data, error } = await supabase.from("training_plans").delete().eq("id", id.data).eq("user_id", userId).eq("is_active", false).select("id");
  if (error) return { ok: false, message: "Löschen hat nicht geklappt. Bitte versuche es gleich noch einmal." };
  if (!data?.length) return { ok: false, message: "Der aktive Plan kann nicht gelöscht werden. Aktiviere zuerst einen anderen Plan." };
  revalidatePlans();
  return { ok: true };
}

/** Kopie eines Plans als gespeicherter, nicht aktiver Plan (aktuelle Version, inkl. Begründung). */
export async function duplicatePlan(rawId: unknown): Promise<{ ok: true; planId: string } | { ok: false; message: string }> {
  const id = planIdSchema.safeParse(rawId);
  if (!id.success) return { ok: false, message: "Unbekannter Plan." };
  const { supabase, userId } = await requireUser();
  const [plan, names] = await Promise.all([getPlanById(supabase, userId, id.data), supabase.from("training_plans").select("name").eq("user_id", userId)]);
  if (!plan) return { ok: false, message: "Unbekannter Plan." };
  const v = plan.version;
  const { data: newId, error } = await supabase.rpc("create_training_plan", {
    p_name: copyName(plan.name, (names.data ?? []).map((r) => r.name)),
    p_source: plan.source === "generated" ? "generated" : "manual",
    p_activate: false,
    p_version: {
      split: v.split,
      style: v.style,
      engine_version: TRAINING_ENGINE_VERSION,
      generator_input: v.generator_input,
      rationale: v.rationale,
      volume: v.volume,
      issues: v.issues,
      created_by: "user",
      change_note: `Kopie von „${plan.name}“`.slice(0, 500),
    },
    p_days: v.training_days.map((d) => ({
      name: d.name,
      kind: d.kind,
      weekday: d.weekday,
      notes: d.notes ?? null,
      exercises: d.planned_exercises.map((e) => ({
        exerciseId: e.exercise_id,
        sets: e.sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        targetRir: e.target_rir,
        restSeconds: e.rest_seconds,
        warmupSets: e.warmup_sets,
        supersetGroup: e.superset_group ?? null,
        targetMuscle: e.target_muscle,
        isPriority: e.is_priority,
        notes: e.notes,
        setStyle: e.set_style ?? "straight",
        startWeightKg: e.start_weight_kg ?? null,
      })),
    })),
  });
  if (error) {
    console.error("duplicate plan", error.message);
    return { ok: false, message: "Duplizieren fehlgeschlagen." };
  }
  revalidatePlans();
  return { ok: true, planId: newId as string };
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
        setStyle: e.setStyle ?? "straight",
        startWeightKg: e.startWeightKg ?? null,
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

/** Neuen eigenen Plan speichern; `activate` entscheidet, ob er sofort der aktive Plan wird. */
export async function saveManualPlan(raw: unknown, activate = true): ReturnType<typeof saveManualPlanInner> {
  const { supabase, userId } = await requireUser();
  // Eigene Übungen des Nutzers gelten für Prüfung und Berechnung dieser Anfrage.
  return withCustomExercises(supabase, userId, () => saveManualPlanInner(raw, activate));
}

export async function adoptWorkoutChanges(raw: unknown): ReturnType<typeof adoptWorkoutChangesInner> {
  const { supabase, userId } = await requireUser();
  // Eigene Übungen des Nutzers gelten für Prüfung und Berechnung dieser Anfrage.
  return withCustomExercises(supabase, userId, () => adoptWorkoutChangesInner(raw));
}

/**
 * Neuer generierter Plan aus „Training → Neuer Plan → Generieren“. Ändert nur Trainingsangaben und Pläne:
 * Körperdaten, Gewichtseinträge, Ziele und Ernährungsziel bleiben unberührt (anders als „Angaben ändern“).
 * `activate: false` legt den Plan nur unter „Meine Pläne“ ab.
 */
export async function createGeneratedPlan(
  raw: unknown,
  activate: boolean,
): Promise<{ ok: true; planId: string } | { ok: false; message: string; fieldErrors?: Record<string, string> }> {
  const parsed = planGeneratorSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { ok: false, message: "Bitte prüfe deine Angaben.", fieldErrors };
  }
  const input = parsed.data;
  const { supabase, userId } = await requireUser();
  let generated;
  try {
    generated = generateTrainingPlan(input);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Plan konnte nicht erstellt werden." };
  }
  const { plan, trainingProfile } = generated;
  // Die Angaben gelten künftig auch als Vorbelegung (gleiche Felder wie im Onboarding).
  const prefs = await supabase.from("training_preferences").upsert({
    user_id: userId,
    experience: input.experience,
    days_per_week: input.daysPerWeek,
    session_minutes: input.sessionMinutes,
    preferred_weekdays: input.preferredWeekdays,
    location: input.location,
    equipment: input.location === "gym" ? [] : input.equipment,
    preferred_exercise_ids: input.preferredExerciseIds,
    excluded_exercise_ids: input.excludedExerciseIds,
    limitations: input.limitations,
    priorities: input.priorities,
  });
  if (prefs.error) {
    console.error("training_preferences", prefs.error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  const { data: newId, error } = await supabase.rpc("create_training_plan", {
    p_name: generatedPlanName(plan.split, plan.days.length),
    p_source: "generated",
    p_activate: activate,
    p_version: {
      split: plan.split,
      style: plan.style,
      engine_version: plan.engineVersion,
      generator_input: trainingProfile,
      rationale: plan.rationale,
      volume: plan.volume.filter((v) => v.targetSets > 0 || v.effectiveSets > 0),
      issues: plan.issues,
      created_by: "engine",
      change_note: "Neu generiert",
    },
    p_days: plan.days.map((d) => ({ name: d.name, kind: d.kind, weekday: d.weekday, exercises: d.exercises })),
  });
  if (error) {
    console.error("create_training_plan", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen. Bitte versuche es erneut." };
  }
  revalidatePlans();
  return { ok: true, planId: newId as string };
}
