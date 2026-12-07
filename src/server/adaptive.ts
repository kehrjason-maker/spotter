import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ADAPTIVE_RULES, adaptiveEstimate, dailyRecords, type AdaptiveResult } from "@/lib/domain/nutrition/adaptive";
import { macroTargets, type MacroTargets } from "@/lib/domain/nutrition/macros";
import { addDays } from "@/lib/dates";
import type { NutritionTargetRow, ProfileRow } from "@/server/queries";

/** Mindestabstand zwischen zwei Zieländerungen, damit sich ein neues Ziel erst im Gewicht zeigen kann. */
export const MIN_DAYS_BETWEEN_CHANGES = 7;

export type AdaptiveSuggestion =
  | { kind: "not_applicable"; reason: string }
  | { kind: "wait"; reason: string; result: AdaptiveResult | null }
  | { kind: "insufficient"; result: AdaptiveResult }
  | { kind: "fits"; result: AdaptiveResult }
  | { kind: "suggest"; result: AdaptiveResult; macros: MacroTargets; priorTdee: number };

interface Explanation {
  bmr?: number;
  tdee?: number;
  plannedWeeklyChangeKg?: number;
  adaptive?: { estimatedTdee?: number };
}

/**
 * Prüft, ob die Daten der letzten vier Wochen eine Anpassung des Kalorienziels nahelegen.
 * Ändert nichts: Übernommen wird ein Vorschlag erst nach Bestätigung (`acceptAdaptiveTarget`).
 */
export async function adaptiveSuggestion(db: SupabaseClient, userId: string, profile: ProfileRow, targetIn: NutritionTargetRow | null | Promise<NutritionTargetRow | null>, today: string): Promise<AdaptiveSuggestion> {
  const end = addDays(today, -1); // heute ist noch nicht vollständig
  const start = addDays(end, -(ADAPTIVE_RULES.windowDays - 1));
  // Verlaufsdaten parallel zum Ziel laden (zwei kleine Abfragen; bei eigenem Ziel ungenutzt).
  const dataP = Promise.all([
    db.from("food_logs").select("logged_date, kcal").eq("user_id", userId).is("deleted_at", null).gte("logged_date", start).lte("logged_date", end).limit(5000),
    db.from("weight_logs").select("measured_on, weight_kg").eq("user_id", userId).gte("measured_on", start).lte("measured_on", end).order("measured_on"),
  ]);
  dataP.catch(() => {});
  const target = await targetIn;
  if (!target) return { kind: "not_applicable", reason: "Kein Kalorienziel." };
  if (target.method === "manual") return { kind: "not_applicable", reason: "Selbst festgelegtes Ziel." };
  const x = target.explanation as Explanation;
  const bmr = typeof x.bmr === "number" ? x.bmr : null;
  const priorTdee = typeof x.adaptive?.estimatedTdee === "number" ? x.adaptive.estimatedTdee : typeof x.tdee === "number" ? x.tdee : null;
  if (!bmr || !priorTdee || !profile.height_cm) return { kind: "not_applicable", reason: "Herleitung des Ziels unvollständig." };

  const [logs, weights] = await dataP;
  const intake = (logs.data ?? []).map((r) => ({ date: r.logged_date as string, kcal: r.kcal === null ? null : Number(r.kcal) }));
  const w = (weights.data ?? []).map((r) => ({ date: r.measured_on as string, weightKg: Number(r.weight_kg) }));
  const first = [...intake.map((i) => i.date), ...w.map((i) => i.date)].sort()[0];
  const days: string[] = [];
  if (first) for (let d = first; d <= end; d = addDays(d, 1)) days.push(d);
  const result = adaptiveEstimate(
    { records: dailyRecords(days, intake, w, target.kcal), currentTargetKcal: target.kcal, priorTdee, plannedWeeklyChangeKg: x.plannedWeeklyChangeKg ?? 0, bmr },
    end,
  );

  const sinceChange = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${target.effective_from}T00:00:00Z`)) / 86_400_000);
  if (result.status !== "ok") return { kind: "insufficient", result };
  if (sinceChange < MIN_DAYS_BETWEEN_CHANGES) return { kind: "wait", reason: `Dein Ziel wurde ${sinceChange === 0 ? "heute" : sinceChange === 1 ? "gestern" : `vor ${sinceChange} Tagen`} geändert. Neue Vorschläge frühestens nach ${MIN_DAYS_BETWEEN_CHANGES} Tagen.`, result };
  if (!result.requiresConfirmation) return { kind: "fits", result };
  const weightKg = w.length ? w[w.length - 1].weightKg : null;
  if (!weightKg) return { kind: "insufficient", result };
  const macros = macroTargets({
    kcal: result.suggestedTargetKcal!,
    weightKg,
    heightCm: profile.height_cm,
    inDeficit: result.suggestedTargetKcal! < result.estimatedTdee!,
    bodyFatPct: profile.body_fat_pct,
  });
  return { kind: "suggest", result, macros, priorTdee };
}
