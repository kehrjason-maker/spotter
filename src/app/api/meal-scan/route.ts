import { NextResponse } from "next/server";
import { z } from "zod";
import { sanitizeScan } from "@/lib/domain/nutrition/meal-scan/schema";
import { MEAL_TEXT_MAX, normalizeMealText } from "@/lib/domain/nutrition/meal-scan/text";
import { costMicroUsd } from "@/lib/domain/nutrition/meal-scan/usage";
import { createClient } from "@/lib/supabase/server";
import { getProvider, ProviderError, type ScanImage } from "@/server/meal-scan/provider";
import { adminOrNull, consume, hasConsent, hasUnlock, knownReference, personalContext, refund, resolveFoods, scanLimit, userToday } from "@/server/meal-scan/service";

/** Eine Analyse darf höchstens so lange dauern; danach Abbruch mit verständlicher Meldung. */
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 3_000_000;
const TYPES = { "image/jpeg": [0xff, 0xd8, 0xff], "image/png": [0x89, 0x50, 0x4e, 0x47], "image/webp": [0x52, 0x49, 0x46, 0x46] } as const;

/** Laufende Analysen je Nutzer (Schutz vor parallelen Doppelanfragen innerhalb einer Instanz). */
const running = new Set<string>();

const fail = (status: number, code: string, message: string, extra: Record<string, unknown> = {}) => NextResponse.json({ ok: false, code, message, ...extra }, { status });

/**
 * Analysiert 1–2 Fotos einer Mahlzeit oder eine gesprochene/getippte Beschreibung (Feld `text`). Ablauf: Anmeldung → Einwilligung → Anbieter → Limit →
 * KI (Erkennung + Mengen) → serverseitige Prüfung → Datenbankzuordnung → Protokoll.
 * Fotos bleiben nur im Arbeitsspeicher dieser Anfrage und werden nicht gespeichert.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return fail(401, "auth", "Bitte melde dich erneut an.");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "invalid", "Die Fotos konnten nicht gelesen werden.");
  }
  const key = z.uuid().safeParse(form.get("requestKey"));
  if (!key.success) return fail(400, "invalid", "Ungültige Anfrage.");
  const files = form.getAll("image").filter((f): f is File => f instanceof File).slice(0, 2);
  const rawText = form.get("text");
  const textMode = typeof rawText === "string";
  // Text wird nur für die Anfrage verwendet und nicht gespeichert (Protokoll enthält nur das Ergebnis).
  const text = textMode ? normalizeMealText(rawText.slice(0, MEAL_TEXT_MAX * 2)) : null;
  if (textMode && !text) return fail(400, "invalid", "Bitte beschreibe kurz, was du isst, z. B. „200 g Reis mit Hähnchen“.");
  if (!textMode && !files.length) return fail(400, "invalid", "Bitte ein Foto aufnehmen oder auswählen.");

  const images: ScanImage[] = [];
  let bytes = 0;
  for (const f of textMode ? [] : files) {
    if (f.size > MAX_IMAGE_BYTES) return fail(413, "too_large", "Das Foto ist zu groß. Bitte erneut aufnehmen.");
    const buf = new Uint8Array(await f.arrayBuffer());
    const type = (Object.keys(TYPES) as (keyof typeof TYPES)[]).find((t) => TYPES[t].every((b, i) => buf[i] === b));
    if (!type) return fail(415, "invalid_image", "Dieses Dateiformat wird nicht unterstützt (JPEG, PNG oder WebP).");
    bytes += buf.byteLength;
    images.push({ mediaType: type, base64: Buffer.from(buf).toString("base64") });
  }

  if (!(await hasUnlock(supabase, userId))) return fail(403, "locked", "Die KI-Erfassung ist nur mit Freischaltcode verfügbar.");
  if (!(await hasConsent(supabase, userId, "ai_meal_scan"))) return fail(403, "consent", "Bitte zuerst der Übermittlung an den KI-Anbieter zustimmen.");
  const provider = await getProvider();
  if (!provider.ok) return fail(503, "unavailable", provider.reason);
  const admin = adminOrNull();
  if (!admin) return fail(503, "unavailable", "Die KI-Erfassung ist noch nicht vollständig eingerichtet (Server-Schlüssel fehlt).");

  // Doppelte Anfrage mit demselben Schlüssel: vorhandenes Ergebnis zurückgeben statt erneut zu zahlen.
  const { data: existing } = await admin.from("meal_scans").select("id, status, result").eq("user_id", userId).eq("request_key", key.data).maybeSingle();
  if ((existing?.status === "analyzed" || existing?.status === "saved") && existing.result) {
    const scan = existing.result as ReturnType<typeof sanitizeScan>;
    return NextResponse.json({ ok: true, scanId: existing.id, scan, resolved: scan ? await resolveFoods(supabase, scan) : [] });
  }
  if (existing) return fail(409, "duplicate", "Diese Analyse läuft bereits.");
  if (running.has(userId)) return fail(409, "busy", "Es läuft bereits eine Analyse. Bitte kurz warten.");

  const day = await userToday(supabase, userId);
  const limit = await scanLimit(supabase, userId, "meal_scan");
  if (!(await consume(admin, userId, "meal_scan", limit, day))) return fail(429, "limit", `Tageslimit erreicht (${limit} KI-Analysen pro Tag). Du kannst weiterhin manuell eintragen.`, { limit });

  const { data: row, error: insertError } = await admin
    .from("meal_scans")
    .insert({ user_id: userId, request_key: key.data, kind: textMode ? "text" : "photo", provider: provider.provider.name, model: provider.provider.model, image_count: images.length, image_bytes: textMode ? null : bytes })
    .select("id")
    .single();
  if (insertError) {
    await refund(admin, userId, "meal_scan", day);
    return fail(409, "duplicate", "Diese Analyse läuft bereits.");
  }

  running.add(userId);
  const started = Date.now();
  try {
    const context = (await hasConsent(supabase, userId, "ai_meal_scan_personalization")) ? await personalContext(supabase, userId) : "";
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]);
    const call = text ? await provider.provider.analyzeText({ text, context, signal }) : await provider.provider.analyze({ images, context, signal });
    const scan = sanitizeScan(call.output, knownReference);
    const cost = costMicroUsd(call.model, call.usage);
    const usageCols = {
      model: call.model,
      input_tokens: call.usage.inputTokens,
      output_tokens: call.usage.outputTokens,
      cache_read_tokens: call.usage.cacheReadTokens,
      cache_write_tokens: call.usage.cacheWriteTokens,
      cost_micro_usd: cost,
      duration_ms: Date.now() - started,
    };
    if (!scan) {
      await admin.from("meal_scans").update({ ...usageCols, status: "failed", error: "invalid_output" }).eq("id", row.id);
      await refund(admin, userId, "meal_scan", day);
      return fail(502, "invalid_output", "Die Analyse hat kein verwertbares Ergebnis geliefert. Bitte erneut versuchen oder manuell eintragen.");
    }
    const resolved = await resolveFoods(supabase, scan);
    await admin.from("meal_scans").update({ ...usageCols, status: "analyzed", result: scan }).eq("id", row.id);
    return NextResponse.json({ ok: true, scanId: row.id, scan, resolved, durationMs: usageCols.duration_ms });
  } catch (e) {
    const raw = e instanceof ProviderError ? e.kind : request.signal.aborted ? "cancelled" : "upstream";
    // Abbruch durch die Zeitgrenze (nicht durch den Nutzer) ist eine Zeitüberschreitung.
    const timedOut = raw === "timeout" || (e instanceof Error && e.name === "TimeoutError") || (raw === "cancelled" && !request.signal.aborted);
    const kind = timedOut ? "timeout" : raw;
    await admin.from("meal_scans").update({ status: kind === "cancelled" ? "cancelled" : "failed", error: (timedOut ? "timeout" : e instanceof ProviderError ? `${kind}: ${e.message}` : kind).slice(0, 200), duration_ms: Date.now() - started }).eq("id", row.id);
    // Ausfälle des Anbieters zählen nicht gegen das Limit; abgebrochene Analysen schon (Kosten können angefallen sein).
    if (kind !== "cancelled") await refund(admin, userId, "meal_scan", day);
    if (kind === "cancelled") return fail(499, "cancelled", "Analyse abgebrochen.");
    if (timedOut) return fail(504, "timeout", "Die Analyse hat zu lange gedauert. Bitte erneut versuchen oder manuell eintragen.");
    if (kind === "rate_limited") return fail(503, "busy", "Der KI-Anbieter ist gerade ausgelastet. Bitte gleich noch einmal versuchen.");
    if (kind === "refused") return fail(422, "refused", textMode ? "Diese Beschreibung kann nicht analysiert werden." : "Dieses Foto kann nicht analysiert werden.");
    if (kind === "unavailable" && e instanceof ProviderError) return fail(503, "unavailable", e.message);
    console.error("meal-scan", e instanceof Error ? e.message : e);
    return fail(502, "upstream", "Die Analyse ist gerade nicht erreichbar. Du kannst das Essen manuell eintragen.");
  } finally {
    running.delete(userId);
  }
}
