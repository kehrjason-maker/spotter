"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { manualTarget } from "@/lib/domain/nutrition/manual-target";
import { todayInZone } from "@/lib/dates";
import { requireUser } from "@/server/auth";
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
  revalidatePath("/nutrition");
  revalidatePath("/today");
  return { ok: true, warnings: r.warnings };
}
