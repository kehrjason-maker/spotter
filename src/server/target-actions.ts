"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { manualTarget } from "@/lib/domain/nutrition/manual-target";
import { todayInZone } from "@/lib/dates";
import { NUTRITION_ENGINE_VERSION } from "@/lib/domain/nutrition/energy";
import { adaptiveSuggestion } from "@/server/adaptive";
import { requireUser } from "@/server/auth";
import { getEntitlement, hasFeature } from "@/server/entitlements";
import { getCurrentNutritionTarget, getProfile } from "@/server/queries";

const schema = z.object({ kcal: z.number().int(), proteinG: z.number().int(), fatG: z.number().int() });

export type TargetActionResult = { ok: true; warnings: string[] } | { ok: false; errors: string[] };

/**
 * Speichert ein manuelles Tagesziel ab heute (neuer Eintrag, die Historie bleibt erhalten).
 * Harte Sicherheitsgrenzen werden serverseitig erneut geprüft.
 */
export async function saveManualTarget(input: unknown): Promise<TargetActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: ["Bitte ganze Zahlen eingeben."] };
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile) return { ok: false, errors: ["Profil nicht gefunden."] };
  const today = todayInZone(profile.timezone);
  const [current, weight] = await Promise.all([
    getCurrentNutritionTarget(supabase, userId, today),
    supabase.from("weight_logs").select("weight_kg").eq("user_id", userId).order("measured_on", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const prev = (current?.explanation ?? {}) as Record<string, unknown>;
  const bmr = typeof prev.bmr === "number" ? prev.bmr : null;
  const weightKg = weight.data?.weight_kg ? Number(weight.data.weight_kg) : null;
  const r = manualTarget(parsed.data, { weightKg, bmr });
  if (!r.ok) return { ok: false, errors: r.errors };
  const { error } = await supabase.from("nutrition_targets").insert({
    user_id: userId,
    effective_from: today,
    kcal: r.kcal,
    protein_g: r.proteinG,
    carbs_g: r.carbsG,
    fat_g: r.fatG,
    fiber_g: current?.fiber_g ?? null,
    water_ml: current?.water_ml ?? null,
    method: "manual",
    // Herleitung des berechneten Ziels bleibt zur Erklärung erhalten.
    explanation: { ...prev, manual: true, warnings: r.warnings, previousMethod: current?.method ?? null },
  });
  if (error) return { ok: false, errors: ["Speichern fehlgeschlagen."] };
  revalidatePath("/nutrition", "layout");
  revalidatePath("/today");
  return { ok: true, warnings: r.warnings };
}

/**
 * Vorschlag der adaptiven Anpassung übernehmen. Der Server rechnet neu und speichert nur, wenn der
 * bestätigte Wert noch dem aktuellen Vorschlag entspricht. Die Historie bleibt erhalten.
 */
export async function acceptAdaptiveTarget(expectedKcal: number): Promise<TargetActionResult> {
  const { supabase, userId } = await requireUser();
  if (!hasFeature(await getEntitlement(supabase, userId), "adaptive_nutrition")) return { ok: false, errors: ["In deinem Plan nicht enthalten."] };
  const profile = await getProfile(supabase, userId);
  if (!profile) return { ok: false, errors: ["Profil nicht gefunden."] };
  const today = todayInZone(profile.timezone);
  const current = await getCurrentNutritionTarget(supabase, userId, today);
  const s = await adaptiveSuggestion(supabase, userId, profile, current, today);
  if (s.kind !== "suggest" || !current || s.result.suggestedTargetKcal !== expectedKcal) return { ok: false, errors: ["Der Vorschlag ist nicht mehr aktuell. Bitte Seite neu laden."] };
  const r = s.result;
  const prev = (current.explanation ?? {}) as Record<string, unknown>;
  const { error } = await supabase.from("nutrition_targets").insert({
    user_id: userId,
    effective_from: today,
    kcal: r.suggestedTargetKcal,
    protein_g: s.macros.proteinG,
    carbs_g: s.macros.carbsG,
    fat_g: s.macros.fatG,
    fiber_g: s.macros.fiberG,
    water_ml: s.macros.waterMl,
    method: "adaptive",
    engine_version: NUTRITION_ENGINE_VERSION,
    explanation: {
      ...prev,
      dailyAdjustment: r.suggestedTargetKcal! - r.estimatedTdee!,
      notes: [...r.limits, ...s.macros.notes],
      proteinPerKg: s.macros.proteinPerKg,
      referenceWeightKg: s.macros.referenceWeightKg,
      adaptive: {
        estimatedTdee: r.estimatedTdee,
        priorTdee: s.priorTdee,
        avgIntakeKcal: r.avgIntakeKcal,
        trendChangeKgPerWeek: r.trendChangeKgPerWeek,
        loggedDays: r.loggedDays,
        weighIns: r.weighIns,
        windowDays: r.windowDays,
        previousKcal: current.kcal,
        previousTargetId: current.id,
        acceptedOn: today,
      },
    },
  });
  if (error) return { ok: false, errors: ["Speichern fehlgeschlagen."] };
  revalidatePath("/nutrition", "layout");
  revalidatePath("/today");
  return { ok: true, warnings: r.limits };
}

/** Übernommene Anpassung rückgängig machen: das vorherige Ziel gilt wieder ab heute. */
export async function undoAdaptiveTarget(): Promise<TargetActionResult> {
  const { supabase, userId } = await requireUser();
  const profile = await getProfile(supabase, userId);
  if (!profile) return { ok: false, errors: ["Profil nicht gefunden."] };
  const today = todayInZone(profile.timezone);
  const current = await getCurrentNutritionTarget(supabase, userId, today);
  const a = (current?.explanation as { adaptive?: { previousTargetId?: string; acceptedOn?: string } } | undefined)?.adaptive;
  if (!current || current.method !== "adaptive" || !a?.previousTargetId || a.acceptedOn !== today) return { ok: false, errors: ["Nichts zum Rückgängigmachen."] };
  const { data: prev } = await supabase.from("nutrition_targets").select("*").eq("id", a.previousTargetId).eq("user_id", userId).maybeSingle();
  if (!prev) return { ok: false, errors: ["Vorheriges Ziel nicht gefunden."] };
  const { error } = await supabase.from("nutrition_targets").insert({
    user_id: userId,
    effective_from: today,
    kcal: prev.kcal,
    protein_g: prev.protein_g,
    carbs_g: prev.carbs_g,
    fat_g: prev.fat_g,
    fiber_g: prev.fiber_g,
    water_ml: prev.water_ml,
    method: prev.method,
    engine_version: prev.engine_version,
    explanation: { ...(prev.explanation as Record<string, unknown>), restoredFrom: current.id },
  });
  if (error) return { ok: false, errors: ["Speichern fehlgeschlagen."] };
  revalidatePath("/nutrition", "layout");
  revalidatePath("/today");
  return { ok: true, warnings: [] };
}
