"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sanitizeCorrection, type CorrectionOp } from "@/lib/domain/nutrition/meal-scan/schema";
import { costMicroUsd } from "@/lib/domain/nutrition/meal-scan/usage";
import { currentUser } from "@/server/auth";
import { getProvider, providerLabel, providerReadiness, ProviderError } from "@/server/meal-scan/provider";
import { consentVersion, adminOrNull, consume, hasConsent, hasUnlock, knownReference, refund, scanLimit, usedToday, userToday } from "@/server/meal-scan/service";

export interface MealScanStatus {
  available: boolean;
  /** Ohne Freischaltcode gesperrt. */
  locked: boolean;
  /** Empfänger der Fotos, z. B. „Google (Gemini API, USA)“. */
  provider: string;
  /** Grund, wenn nicht verfügbar (ehrlich, ohne Platzhalter). */
  reason: string | null;
  consent: boolean;
  personalization: boolean;
  limit: number;
  used: number;
}

/** Stand für die Oberfläche: verfügbar? Einwilligungen? Wie viele Analysen heute noch? */
export async function getMealScanStatus(): Promise<MealScanStatus | null> {
  const user = await currentUser();
  if (!user) return null;
  const provider = providerReadiness();
  const [consent, personalization, day, unlocked] = await Promise.all([
    hasConsent(user.supabase, user.userId, "ai_meal_scan"),
    hasConsent(user.supabase, user.userId, "ai_meal_scan_personalization"),
    userToday(user.supabase, user.userId),
    hasUnlock(user.supabase, user.userId),
  ]);
  const [limit, used] = await Promise.all([scanLimit(user.supabase, user.userId, "meal_scan"), usedToday(user.supabase, user.userId, "meal_scan", day)]);
  const reason = !provider.ok ? provider.reason : !adminOrNull() ? "Die KI-Erfassung ist noch nicht vollständig eingerichtet (Server-Schlüssel fehlt)." : null;
  return { available: reason === null, locked: !unlocked, provider: providerLabel(), reason, consent, personalization, limit, used };
}

/** Einwilligung zur Foto-Analyse (und optional Personalisierung) erteilen oder widerrufen. */
export async function setMealScanConsent(input: { scan: boolean; personalization: boolean }): Promise<{ ok: boolean }> {
  const parsed = z.object({ scan: z.boolean(), personalization: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const user = await currentUser();
  if (!user) return { ok: false };
  const rows = [
    { user_id: user.userId, consent_type: "ai_meal_scan", version: consentVersion(), granted: parsed.data.scan },
    { user_id: user.userId, consent_type: "ai_meal_scan_personalization", version: consentVersion(), granted: parsed.data.scan && parsed.data.personalization },
  ];
  const { error } = await user.supabase.from("consents").insert(rows);
  if (error) console.error("setMealScanConsent", error.message);
  revalidatePath("/profile");
  return { ok: !error };
}

export type CorrectionResult = { ok: true; ops: CorrectionOp[] } | { ok: false; message: string };

/**
 * Korrektur per KI übersetzen – nur, wenn der lokale Parser sie nicht versteht.
 * `meal` ist die aktuelle Liste der Bestandteile (Name + Menge), keine weiteren Daten.
 */
export async function interpretMealCorrection(input: { scanId: string; text: string; meal: string }): Promise<CorrectionResult> {
  const parsed = z.object({ scanId: z.uuid(), text: z.string().trim().min(2).max(300), meal: z.string().max(3000) }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Bitte die Korrektur kürzer formulieren." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  if (!(await hasUnlock(user.supabase, user.userId))) return { ok: false, message: "Die KI-Erfassung ist nicht freigeschaltet." };
  if (!(await hasConsent(user.supabase, user.userId, "ai_meal_scan"))) return { ok: false, message: "Keine Einwilligung zur KI-Analyse." };
  const provider = await getProvider();
  const admin = adminOrNull();
  if (!provider.ok || !admin) return { ok: false, message: "Diese Korrektur konnte nicht verstanden werden. Bitte Menge oder Lebensmittel direkt in der Liste ändern." };
  const day = await userToday(user.supabase, user.userId);
  const limit = await scanLimit(user.supabase, user.userId, "meal_scan_correction");
  if (!(await consume(admin, user.userId, "meal_scan_correction", limit, day))) return { ok: false, message: "Tageslimit für KI-Korrekturen erreicht. Bitte direkt in der Liste ändern." };
  const started = Date.now();
  try {
    const call = await provider.provider.interpretCorrection({ text: parsed.data.text, meal: parsed.data.meal, signal: AbortSignal.timeout(25_000) });
    await admin.from("meal_scans").insert({
      user_id: user.userId,
      request_key: crypto.randomUUID(),
      kind: "correction",
      status: "analyzed",
      provider: provider.provider.name,
      model: call.model,
      input_tokens: call.usage.inputTokens,
      output_tokens: call.usage.outputTokens,
      cache_read_tokens: call.usage.cacheReadTokens,
      cache_write_tokens: call.usage.cacheWriteTokens,
      cost_micro_usd: costMicroUsd(call.model, call.usage),
      duration_ms: Date.now() - started,
    });
    const ops = sanitizeCorrection(call.output, knownReference);
    if (!ops) return { ok: false, message: "Das habe ich nicht verstanden. Beispiele: „200 g Reis“, „ohne Öl“, „nur die Hälfte“." };
    return { ok: true, ops };
  } catch (e) {
    await refund(admin, user.userId, "meal_scan_correction", day);
    if (e instanceof ProviderError && e.kind === "timeout") return { ok: false, message: "Die Korrektur hat zu lange gedauert." };
    return { ok: false, message: "Die Korrektur ist gerade nicht möglich. Bitte direkt in der Liste ändern." };
  }
}

const finalSchema = z
  .array(
    z.object({
      name: z.string().max(200),
      referenceId: z.number().int().nullable(),
      grams: z.number().positive().max(5000),
      aiGrams: z.number().positive().max(5000).nullable(),
      origin: z.enum(["ai", "user", "question"]),
      match: z.enum(["reference", "database", "barcode", "label", "user", "none"]),
    }),
  )
  .max(40);

/** Merkt sich, was aus dem Scan gespeichert wurde (für Lernhinweise). Fehler sind unkritisch. */
export async function markMealScanSaved(input: { scanId: string; final: unknown }): Promise<void> {
  const id = z.uuid().safeParse(input.scanId);
  const final = finalSchema.safeParse(input.final);
  const user = await currentUser();
  const admin = adminOrNull();
  if (!id.success || !final.success || !user || !admin) return;
  await admin.from("meal_scans").update({ status: "saved", final: final.data, saved_at: new Date().toISOString() }).eq("id", id.data).eq("user_id", user.userId);
}

/** Löscht den eigenen Scan-Verlauf (erkannte Lebensmittel und Mengen; Fotos werden ohnehin nie gespeichert). */
export async function deleteMealScanHistory(): Promise<{ ok: boolean; deleted: number }> {
  const user = await currentUser();
  if (!user) return { ok: false, deleted: 0 };
  const { data, error } = await user.supabase.from("meal_scans").delete().eq("user_id", user.userId).select("id");
  return { ok: !error, deleted: data?.length ?? 0 };
}

const CODE_ERRORS: Record<string, string> = {
  invalid_code: "Dieser Code ist ungültig oder abgelaufen.",
  code_exhausted: "Dieser Code wurde bereits zu oft eingelöst.",
  already_unlocked: "Die KI-Erfassung (Foto und Sprache) ist bei dir bereits freigeschaltet.",
};

/** Freischaltcode für die Foto-Erfassung einlösen (atomar in der Datenbank geprüft). */
export async function redeemMealScanCode(code: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = z.string().trim().min(4).max(40).safeParse(code);
  if (!parsed.success) return { ok: false, message: "Bitte einen Freischaltcode eingeben." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { error } = await user.supabase.rpc("redeem_feature_code", { p_code: parsed.data });
  if (error) {
    const key = Object.keys(CODE_ERRORS).find((k) => error.message.includes(k));
    return { ok: false, message: key ? CODE_ERRORS[key] : "Einlösen fehlgeschlagen." };
  }
  revalidatePath("/profile");
  return { ok: true };
}
