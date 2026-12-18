"use server";

import { generatedPlanName } from "@/lib/domain/training/plan-info";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { computeSetup } from "@/lib/domain/onboarding/setup";
import { NUTRITION_ENGINE_VERSION } from "@/lib/domain/nutrition/energy";
import { todayInZone } from "@/lib/dates";
import { onboardingSchema } from "@/lib/validation/onboarding";
import { requireUser } from "@/server/auth";

export interface OnboardingResult {
  error?: string;
  fieldErrors?: Record<string, string>;
}

const CONSENT_VERSION = "2026-12-draft";

/**
 * Onboarding speichern. `createPlan: false` (nur beim ersten Onboarding): Ziele und Einstellungen speichern,
 * aber keinen Plan erzeugen – der Nutzer baut, importiert oder trainiert frei (kein erzwungener Generator-Plan).
 */
export async function completeOnboarding(raw: unknown, options: { createPlan?: boolean } = {}): Promise<OnboardingResult> {
  const { supabase, userId } = await requireUser();
  const parsed = onboardingSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { error: "Bitte prüfe deine Angaben.", fieldErrors };
  }
  const input = parsed.data;

  const { data: profile } = await supabase.from("profiles").select("timezone, onboarding_completed_at").eq("id", userId).single();
  const timezone = profile?.timezone ?? "Europe/Berlin";
  const today = todayInZone(timezone);
  const isEdit = Boolean(profile?.onboarding_completed_at);
  // Erstes Onboarding nach einem Import (neues Konto importiert zuerst): den importierten aktiven Plan nie
  // stillschweigend durch einen generierten ersetzen. Neu generieren geht später bewusst über „Neuen Plan generieren lassen“.
  const { data: activePlan } = isEdit ? { data: null } : await supabase.from("training_plans").select("id").eq("user_id", userId).eq("is_active", true).maybeSingle();
  const createPlan = isEdit || (options.createPlan !== false && !activePlan);

  let setup;
  try {
    setup = computeSetup(input, Number(today.slice(0, 4)));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Plan konnte nicht erstellt werden." };
  }

  const fail = (step: string, err: { message: string } | null) => {
    if (err) {
      console.error(`[onboarding] ${step}`, err.message);
      return { error: "Speichern fehlgeschlagen. Deine Eingaben sind noch da – bitte versuche es erneut." };
    }
    return null;
  };

  // Einwilligung zuerst: ohne sie keine Verarbeitung von Gesundheitsdaten.
  let r = fail(
    "consent",
    (await supabase.from("consents").insert({ user_id: userId, consent_type: "health_data_processing", version: CONSENT_VERSION, granted: true })).error,
  );
  if (r) return r;

  r = fail(
    "profile",
    (
      await supabase
        .from("profiles")
        .update({
          display_name: input.displayName,
          birth_year: input.birthYear,
          sex: input.sex,
          height_cm: input.heightCm,
          body_fat_pct: input.bodyFatPct,
          activity_level: input.activityLevel,
          avg_daily_steps: input.avgDailySteps,
        })
        .eq("id", userId)
    ).error,
  );
  if (r) return r;

  r = fail("goal-deactivate", (await supabase.from("user_goals").update({ is_active: false }).eq("user_id", userId).eq("is_active", true)).error);
  if (r) return r;
  r = fail(
    "goal",
    (
      await supabase.from("user_goals").insert({
        user_id: userId,
        primary_goal: input.primaryGoal,
        secondary_goal: input.secondaryGoal,
        rate_preference: input.ratePreference,
      })
    ).error,
  );
  if (r) return r;

  r = fail(
    "training-prefs",
    (
      await supabase.from("training_preferences").upsert({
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
      })
    ).error,
  );
  if (r) return r;

  r = fail(
    "nutrition-prefs",
    (
      await supabase.from("nutrition_preferences").upsert({
        user_id: userId,
        diet_type: input.dietType,
        allergies: input.allergies,
        intolerances: input.intolerances,
        meals_per_day: input.mealsPerDay,
      })
    ).error,
  );
  if (r) return r;

  const { plan, trainingProfile } = setup;
  const { error: planError } = !createPlan ? { error: null } : await supabase.rpc("create_training_plan", {
    p_name: generatedPlanName(plan.split, plan.days.length),
    p_source: "generated",
    p_activate: true,
    p_version: {
      split: plan.split,
      style: plan.style,
      engine_version: plan.engineVersion,
      generator_input: trainingProfile,
      rationale: plan.rationale,
      volume: plan.volume.filter((v) => v.targetSets > 0 || v.effectiveSets > 0),
      issues: plan.issues,
      created_by: "engine",
      change_note: isEdit ? "Neu erstellt nach geänderten Angaben" : "Erstellt im Onboarding",
    },
    p_days: plan.days.map((d) => ({ name: d.name, kind: d.kind, weekday: d.weekday, exercises: d.exercises })),
  });
  r = fail("plan", planError);
  if (r) return r;

  const { energy, target, macros } = setup;
  r = fail(
    "nutrition-target",
    (
      await supabase.from("nutrition_targets").insert({
        user_id: userId,
        effective_from: today,
        kcal: target.kcal,
        protein_g: macros.proteinG,
        carbs_g: macros.carbsG,
        fat_g: macros.fatG,
        fiber_g: macros.fiberG,
        water_ml: macros.waterMl,
        method: "formula",
        engine_version: NUTRITION_ENGINE_VERSION,
        explanation: {
          bmr: energy.bmr,
          bmrMethod: energy.bmrMethod,
          dailyLifeFactor: energy.dailyLifeFactor,
          dailyLifeSource: energy.dailyLifeSource,
          trainingKcalPerDay: energy.trainingKcalPerDay,
          tdee: energy.tdee,
          dailyAdjustment: target.dailyAdjustment,
          plannedWeeklyChangeKg: target.plannedWeeklyChangeKg,
          limited: target.limited,
          notes: [...target.notes, ...macros.notes],
          proteinPerKg: macros.proteinPerKg,
          referenceWeightKg: macros.referenceWeightKg,
          strategy: setup.strategy,
        },
      })
    ).error,
  );
  if (r) return r;

  // Beim Ändern der Angaben ist das Gewicht mit dem letzten Eintrag vorbelegt: Unverändert ist es keine neue
  // Messung und wird nicht als heutiger Eintrag gespeichert (sonst entstünde ein erfundener Messwert).
  const { data: lastWeight } = isEdit
    ? await supabase.from("weight_logs").select("weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  if (!lastWeight || Number(lastWeight.weight_kg) !== input.weightKg) {
    r = fail(
      "weight",
      (
        await supabase
          .from("weight_logs")
          .upsert({ user_id: userId, measured_on: today, weight_kg: input.weightKg, source: "manual" }, { onConflict: "user_id,measured_on,source" })
      ).error,
    );
    if (r) return r;
  }

  if (!isEdit) {
    await supabase
      .from("product_events")
      .insert([{ user_id: userId, event: "onboarding_completed" }, ...(createPlan ? [{ user_id: userId, event: "first_plan_created" }] : [])]);
  }
  r = fail(
    "complete",
    (await supabase.from("profiles").update({ onboarding_completed_at: new Date().toISOString() }).eq("id", userId)).error,
  );
  if (r) return r;

  revalidatePath("/", "layout");
  redirect(isEdit ? "/training?updated=1" : "/training?welcome=1");
}
