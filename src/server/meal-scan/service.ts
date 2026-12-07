import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { todayInZone } from "@/lib/dates";
import type { ResolvedFood } from "@/lib/domain/nutrition/meal-scan/draft";
import { isReference } from "@/lib/domain/nutrition/meal-scan/references";
import type { ScanResult } from "@/lib/domain/nutrition/meal-scan/schema";
import { correctionHints, dailyScanLimit, type CorrectionPair } from "@/lib/domain/nutrition/meal-scan/usage";
import { isValidBarcode } from "@/lib/domain/nutrition/off";
import { createAdminClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/server-env";
import { providerReadiness } from "./provider";
import { getEntitlement } from "@/server/entitlements";
import { FOOD_SELECT, getRecentEntries, rankedFoodSearch, rowToFood, type FoodRow } from "@/server/food-queries";

/** Einwilligung gilt je Empfänger: Wechselt der KI-Anbieter, wird neu gefragt. */
export function consentVersion(): string {
  return `2026-12-meal-scan-2-${serverEnv().MEAL_SCAN_PROVIDER}`;
}
export type ScanFeature = "meal_scan" | "meal_scan_correction";

export async function hasConsent(db: SupabaseClient, userId: string, type: "ai_meal_scan" | "ai_meal_scan_personalization"): Promise<boolean> {
  const { data } = await db.from("consents").select("granted, version").eq("user_id", userId).eq("consent_type", type).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.granted === true && data.version === consentVersion();
}

/** Foto-Erfassung freigeschaltet? (per Code, sofern MEAL_SCAN_REQUIRE_CODE nicht abgeschaltet ist) */
export async function hasUnlock(db: SupabaseClient, userId: string): Promise<boolean> {
  if (serverEnv().MEAL_SCAN_REQUIRE_CODE === "false") return true;
  const { data } = await db.from("feature_unlocks").select("feature").eq("user_id", userId).eq("feature", "meal_scan").maybeSingle();
  return data !== null;
}

export function adminOrNull(): ReturnType<typeof createAdminClient> | null {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}

export async function scanLimit(db: SupabaseClient, userId: string, feature: ScanFeature): Promise<number> {
  const env = serverEnv();
  const plan = (await getEntitlement(db, userId)).plan;
  const base = dailyScanLimit(plan, { freePerDay: env.MEAL_SCAN_DAILY_LIMIT_FREE, proPerDay: env.MEAL_SCAN_DAILY_LIMIT_PRO });
  // Korrekturen per KI: höchstens zwei je möglichem Scan (die meisten versteht der lokale Parser).
  return feature === "meal_scan" ? base : base * 2;
}

export async function userToday(db: SupabaseClient, userId: string): Promise<string> {
  const { data } = await db.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return todayInZone((data?.timezone as string | undefined) ?? "Europe/Berlin");
}

export async function usedToday(db: SupabaseClient, userId: string, feature: ScanFeature, day: string): Promise<number> {
  const { data } = await db.from("usage_counters").select("count").eq("user_id", userId).eq("feature", feature).eq("period_date", day).maybeSingle();
  return (data?.count as number | undefined) ?? 0;
}

/** Zählt eine Nutzung (nur serverseitig). Gibt false zurück, wenn das Tageslimit erreicht ist. */
export async function consume(admin: SupabaseClient, userId: string, feature: ScanFeature, limit: number, day: string): Promise<boolean> {
  const { error } = await admin.rpc("consume_usage", { p_user: userId, p_feature: feature, p_limit: limit, p_day: day });
  if (!error) return true;
  if (error.message.includes("limit_reached")) return false;
  throw new Error(`consume_usage: ${error.message}`);
}

/** Nimmt eine gezählte Nutzung zurück (Ausfall des Anbieters soll nicht zählen). */
export async function refund(admin: SupabaseClient, userId: string, feature: ScanFeature, day: string): Promise<void> {
  const { data } = await admin.from("usage_counters").select("count").eq("user_id", userId).eq("feature", feature).eq("period_date", day).maybeSingle();
  if (data && (data.count as number) > 0) await admin.from("usage_counters").update({ count: (data.count as number) - 1 }).eq("user_id", userId).eq("feature", feature).eq("period_date", day);
}

/**
 * Kontext für die KI (nur mit Einwilligung zur Personalisierung): häufige Lebensmittel mit üblicher
 * Menge, gespeicherte Mahlzeiten, wiederholte Mengenkorrekturen. Keine Gesundheits- oder Körperdaten.
 */
export async function personalContext(db: SupabaseClient, userId: string): Promise<string> {
  const [recent, meals, scans] = await Promise.all([
    getRecentEntries(db, userId),
    db.from("meals").select("name").eq("user_id", userId).order("updated_at", { ascending: false }).limit(8),
    db.from("meal_scans").select("final").eq("user_id", userId).eq("status", "saved").order("created_at", { ascending: false }).limit(40),
  ]);
  const lines: string[] = [];
  const frequent = recent
    .filter((e) => e.amountG)
    .slice(0, 12)
    .map((e) => `${e.name} (~${Math.round(e.amountG!)} g, ${e.uses}×)`);
  if (frequent.length) lines.push(`Häufig gegessen: ${frequent.join("; ")}`);
  const mealNames = (meals.data ?? []).map((m) => m.name as string);
  if (mealNames.length) lines.push(`Gespeicherte Mahlzeiten: ${mealNames.join("; ")}`);
  const pairs: CorrectionPair[] = (scans.data ?? []).flatMap((s) =>
    ((s.final as { name: string; referenceId: number | null; grams: number; aiGrams: number | null }[] | null) ?? []).map((f) => ({ name: f.name, referenceId: f.referenceId, aiGrams: f.aiGrams, finalGrams: f.grams })),
  );
  const hints = correctionHints(pairs);
  if (hints.length) lines.push(`Frühere Mengenkorrekturen (endgültig/geschätzt): ${hints.map((h) => `${h.name} ×${h.ratio}`).join("; ")}`);
  return lines.join("\n");
}

/**
 * Datenbank-Zuordnung je Bestandteil: Barcode (Prüfziffer gültig) → eigene/geteilte Lebensmittel
 * per Suchbegriff oder Marke + Produkt. Nur eindeutige Treffer (alle Suchwörter) werden übernommen.
 */
export async function resolveFoods(db: SupabaseClient, scan: ScanResult): Promise<(ResolvedFood | null)[]> {
  return Promise.all(
    scan.items.map(async (it): Promise<ResolvedFood | null> => {
      const code = it.packaged?.barcode;
      if (code && isValidBarcode(code)) {
        const { data } = await db.from("foods").select(FOOD_SELECT).eq("barcode", code).limit(3);
        const rows = ((data ?? []) as FoodRow[]).map(rowToFood).sort((a, b) => Number(b.source === "user") - Number(a.source === "user"));
        if (rows[0]) return { food: rows[0], match: "barcode" };
      }
      const brandTerm = it.packaged?.brand && it.packaged.product ? `${it.packaged.brand} ${it.packaged.product}` : null;
      const term = brandTerm ?? (it.referenceId === null ? it.searchTerm : null);
      if (!term) return null;
      const hits = await rankedFoodSearch(db, term);
      const best = hits.find((h) => h.all && h.per100.kcal !== null);
      if (!best) return null;
      const { all, ...food } = best;
      void all;
      return { food, match: "database" };
    }),
  );
}

export function knownReference(id: number): boolean {
  return isReference(id);
}

/** Stand der Foto-Erfassung für die Oberfläche, bevor jemand darauf tippt (ohne Anbieter-Code zu laden). */
export interface MealScanAvailability {
  /** Anbieter und Server-Schlüssel eingerichtet. */
  available: boolean;
  /** Ohne Freischaltcode gesperrt. */
  locked: boolean;
  reason: string | null;
}

export async function mealScanAvailability(db: SupabaseClient, userId: string): Promise<MealScanAvailability> {
  const ready = providerReadiness();
  const reason = !ready.ok ? ready.reason : !adminOrNull() ? "Die Foto-Erfassung ist noch nicht vollständig eingerichtet (Server-Schlüssel fehlt)." : null;
  if (reason) return { available: false, locked: true, reason };
  return { available: true, locked: !(await hasUnlock(db, userId)), reason: null };
}
