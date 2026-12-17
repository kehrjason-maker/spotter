"use server";

import { reportServerError } from "@/server/telemetry";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { DiaryEntry, FoodItem } from "@/lib/domain/nutrition/diary";
import { OFF_FIELDS, OFF_LICENSE, isValidBarcode, mapOffProduct, type OffProduct } from "@/lib/domain/nutrition/off";
import { createAdminClient } from "@/lib/supabase/server";
import { diaryBatchSchema } from "@/lib/validation/food";
import { currentUser } from "@/server/auth";
import { FOOD_SELECT, foodSearchPage, getRecentEntries, rankedFoodSearch, rowToFood, type FoodRow } from "@/server/food-queries";

const OFF_BASE = process.env.OFF_BASE_URL || "https://world.openfoodfacts.org";
// Open Food Facts verlangt eine eindeutige Kennung der App (ohne persönliche Daten).
const OFF_HEADERS = { "User-Agent": "Spotter/0.2 (https://spotter-ashy.vercel.app)" };

/**
 * Suche in der eigenen Datenbank (zwischengespeicherte Open-Food-Facts-Produkte und eigene
 * Lebensmittel). Schnell genug für die Suche beim Tippen; fehlertolerant über die zentrale Suche.
 */
export async function searchFoods(query: string): Promise<{ items: FoodItem[] }> {
  const user = await currentUser();
  if (!user) return { items: [] };
  return {
    items: (await rankedFoodSearch(user.supabase, query)).map((r) => {
      const { all, ...f } = r;
      void all;
      return f;
    }),
  };
}

export type FoodPageResult = { ok: true; items: FoodItem[]; hasMore: boolean } | { ok: false; message: string };

/** Eine Seite Suchtreffer (Ernährung 2.0, Pagination auf dem Server). */
export async function searchFoodsPage(query: string, offset = 0): Promise<FoodPageResult> {
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  if (typeof query !== "string" || !Number.isInteger(offset) || offset < 0 || offset > 600) return { ok: false, message: "Ungültige Suche." };
  try {
    return { ok: true, ...(await foodSearchPage(user.supabase, query, offset)) };
  } catch {
    return { ok: false, message: "Die Suche ist gerade nicht erreichbar." };
  }
}

/** Verwendete Lebensmittel (unterschiedlich, mit Anzahl) für „Häufig“ und „Zuletzt“. */
export async function getFoodHistory(): Promise<(DiaryEntry & { uses: number })[]> {
  const user = await currentUser();
  if (!user) return [];
  return getRecentEntries(user.supabase, user.userId, 60, 500);
}

/** Eigene Lebensmittel (neueste zuerst). */
export async function listOwnFoods(): Promise<FoodItem[]> {
  const user = await currentUser();
  if (!user) return [];
  const { data } = await user.supabase.from("foods").select(FOOD_SELECT).eq("owner_id", user.userId).order("created_at", { ascending: false }).limit(100);
  return ((data ?? []) as FoodRow[]).map(rowToFood);
}

// Schutz der Open-Food-Facts-Grenzen (Suche max. 10/min, Produktabruf max. 15/min je IP).
const windowMs = 60_000;
const calls: Record<"search" | "product", number[]> = { search: [], product: [] };
const LIMITS = { search: 8, product: 12 } as const;
function allow(kind: "search" | "product"): boolean {
  const now = Date.now();
  calls[kind] = calls[kind].filter((t) => now - t < windowMs);
  if (calls[kind].length >= LIMITS[kind]) return false;
  calls[kind].push(now);
  return true;
}

export type OnlineResult = { ok: true; items: FoodItem[] } | { ok: false; message: string };

/** Suche in Open Food Facts – nur auf ausdrückliche Anfrage (keine Suche beim Tippen, laut Nutzungsbedingungen). */
export async function searchOnline(query: string): Promise<OnlineResult> {
  const q = query.trim().slice(0, 100);
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  if (q.length < 2) return { ok: false, message: "Bitte mindestens zwei Zeichen eingeben." };
  if (/^\d{8,14}$/.test(q)) return lookupBarcode(q);
  if (!allow("search")) return { ok: false, message: "Die Online-Suche ist gerade ausgelastet. Bitte in einer Minute erneut versuchen." };
  const url = `${OFF_BASE}/cgi/search.pl?${new URLSearchParams({ search_terms: q, search_simple: "1", action: "process", json: "1", page_size: "20", fields: OFF_FIELDS, lc: "de", cc: "de", sort_by: "unique_scans_n" })}`;
  let products: OffProduct[];
  try {
    const res = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(9000), cache: "no-store" });
    if (!res.ok) return { ok: false, message: "Open Food Facts ist gerade nicht erreichbar." };
    products = ((await res.json()) as { products?: OffProduct[] }).products ?? [];
  } catch {
    return { ok: false, message: "Open Food Facts ist gerade nicht erreichbar." };
  }
  const items = products.map(mapOffProduct).filter((f): f is FoodItem => f !== null);
  return { ok: true, items: await cacheFoods(items) };
}

export type BarcodeResult = { ok: true; items: FoodItem[] } | { ok: false; message: string; notFound?: boolean };

/** Produkt per Barcode: zuerst eigene Datenbank, dann Open Food Facts. */
export async function lookupBarcode(code: string): Promise<BarcodeResult> {
  const c = code.trim();
  if (!isValidBarcode(c)) return { ok: false, message: "Ungültiger Barcode (Prüfziffer stimmt nicht)." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  // UPC-A wird teils 12-stellig, teils als EAN-13 mit führender 0 geführt.
  const variants = c.length === 13 && c.startsWith("0") ? [c, c.slice(1)] : c.length === 12 ? [c, `0${c}`] : [c];
  const { data } = await user.supabase.from("foods").select(FOOD_SELECT).in("barcode", variants).limit(5);
  // Eigene Lebensmittel zuerst.
  if (data?.length) return { ok: true, items: (data as FoodRow[]).map(rowToFood).sort((a, b) => Number(b.source === "user") - Number(a.source === "user")) };
  if (!allow("product")) return { ok: false, message: "Die Produktsuche ist gerade ausgelastet. Bitte in einer Minute erneut versuchen." };
  try {
    const res = await fetch(`${OFF_BASE}/api/v2/product/${c}?fields=${OFF_FIELDS}`, { headers: OFF_HEADERS, signal: AbortSignal.timeout(9000), cache: "no-store" });
    if (res.status === 404) return { ok: false, notFound: true, message: "Produkt nicht gefunden." };
    if (!res.ok) return { ok: false, message: "Open Food Facts ist gerade nicht erreichbar." };
    const body = (await res.json()) as { status?: number; product?: OffProduct };
    const food = body.status === 1 && body.product ? mapOffProduct({ ...body.product, code: body.product.code ?? c }) : null;
    if (!food) return { ok: false, notFound: true, message: "Zu diesem Barcode gibt es keine verwendbaren Nährwerte." };
    return { ok: true, items: await cacheFoods([food]) };
  } catch {
    return { ok: false, message: "Open Food Facts ist gerade nicht erreichbar." };
  }
}

/**
 * Legt Online-Treffer mit Barcode in der geteilten Datenbank ab (nur serverseitig, nie aus
 * Nutzereingaben). Ohne Server-Schlüssel werden die Treffer ohne Zwischenspeicher zurückgegeben.
 */
async function cacheFoods(items: FoodItem[]): Promise<FoodItem[]> {
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return items;
  }
  const out: FoodItem[] = [];
  for (const f of items) {
    if (!f.barcode) {
      out.push(f);
      continue;
    }
    const row = {
      source: "open_food_facts",
      source_ref: f.barcode,
      barcode: f.barcode,
      name: f.name,
      brand: f.brand,
      basis: f.basis,
      kcal: f.per100.kcal,
      protein_g: f.per100.proteinG,
      carbs_g: f.per100.carbsG,
      fat_g: f.per100.fatG,
      fiber_g: f.per100.fiberG,
      sugar_g: f.per100.sugarG,
      saturated_fat_g: f.per100.saturatedFatG,
      salt_g: f.per100.saltG,
      data_quality: f.quality,
      license: OFF_LICENSE,
      fetched_at: new Date().toISOString(),
    };
    const { data: existing } = await admin.from("foods").select("id, off_snapshot").eq("barcode", f.barcode).is("owner_id", null).maybeSingle();
    if(existing?.off_snapshot){ out.push({...f,id:existing.id}); continue; }
    let id = existing?.id as string | undefined;
    if (id) await admin.from("foods").update(row).eq("id", id);
    else {
      const { data, error } = await admin.from("foods").insert(row).select("id").single();
      if (error) {
        out.push(f);
        continue;
      }
      id = data.id as string;
    }
    await admin.from("food_portions").delete().eq("food_id", id);
    if (f.portions.length) await admin.from("food_portions").insert(f.portions.map((p) => ({ food_id: id, label: p.label, unit: "portion", grams: p.grams, is_estimate: p.estimated })));
    out.push({ ...f, id: id ?? null });
  }
  return out;
}

export async function getRecentFoods(): Promise<(DiaryEntry & { uses: number })[]> {
  const user = await currentUser();
  if (!user) return [];
  return getRecentEntries(user.supabase, user.userId);
}

export type DiarySyncResult = { ok: true; applied: string[]; stale: string[] } | { ok: false; reason: "auth" | "wrong_user" | "invalid" | "error" };

/**
 * Überträgt Tagebucheinträge (neu, geändert, gelöscht). Idempotent über clientseitige IDs;
 * ein älterer Stand überschreibt nie einen neueren.
 */
export async function syncDiary(entries: unknown, expectedUserId?: string | null): Promise<DiarySyncResult> {
  const parsed = diaryBatchSchema.safeParse(entries);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const user = await currentUser();
  if (!user) return { ok: false, reason: "auth" };
  if (expectedUserId && expectedUserId !== user.userId) return { ok: false, reason: "wrong_user" };
  const ids = parsed.data.map((e) => e.id);
  const { data: existing, error: readErr } = await user.supabase.from("food_logs").select("id, user_id, client_updated_at").in("id", ids);
  if (readErr) return { ok: false, reason: "error" };
  const current = new Map((existing ?? []).map((r) => [r.id as string, Date.parse(r.client_updated_at as string)]));
  const stale = parsed.data.filter((e) => current.has(e.id) && (current.get(e.id) as number) > Date.parse(e.updatedAt)).map((e) => e.id);
  const fresh = parsed.data.filter((e) => !stale.includes(e.id));
  if (fresh.length) {
    const { error } = await user.supabase.from("food_logs").upsert(
      fresh.map((e) => ({
        id: e.id,
        user_id: user.userId,
        logged_date: e.date,
        meal_slot: e.slot,
        meal_label: e.slot === "custom" ? e.label : null,
        food_id: e.foodId,
        name_snapshot: e.name,
        amount_g: e.amountG,
        quantity: e.quantity,
        portion_label: e.portionLabel,
        kcal: e.nutrients.kcal,
        protein_g: e.nutrients.proteinG,
        carbs_g: e.nutrients.carbsG,
        fat_g: e.nutrients.fatG,
        fiber_g: e.nutrients.fiberG,
        client_updated_at: e.updatedAt,
        deleted_at: e.deletedAt,
      })),
      { onConflict: "id" },
    );
    if (error) {
      await reportServerError("food_log", error.code ?? "upsert", error.message);
      // Fremde ID (anderes Konto) scheitert an RLS: als ungültig melden, nicht endlos wiederholen.
      return { ok: false, reason: error.code === "42501" ? "invalid" : "error" };
    }
    revalidatePath("/nutrition", "layout");
    revalidatePath("/today");
  }
  return { ok: true, applied: fresh.map((e) => e.id), stale };
}

const dateSchema = z.iso.date();
export async function getDiaryDay(date: string): Promise<DiaryEntry[] | null> {
  if (!dateSchema.safeParse(date).success) return null;
  const user = await currentUser();
  if (!user) return null;
  const { getDiaryEntries } = await import("@/server/food-queries");
  return getDiaryEntries(user.supabase, user.userId, date, date);
}

/** Legt ein eigenes Lebensmittel an (nur für dieses Konto sichtbar). */
export async function createUserFood(input: unknown): Promise<{ ok: true; food: FoodItem } | { ok: false; message: string }> {
  const { userFoodSchema } = await import("@/lib/validation/food");
  const parsed = userFoodSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Angaben ungültig." };
  const f = parsed.data;
  if (f.barcode && !isValidBarcode(f.barcode)) return { ok: false, message: "Der Barcode ist ungültig (Prüfziffer)." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { data, error } = await user.supabase
    .from("foods")
    .insert({
      owner_id: user.userId,
      source: "user",
      barcode: f.barcode,
      name: f.name,
      brand: f.brand || null,
      basis: f.basis,
      kcal: f.kcal,
      protein_g: f.proteinG,
      carbs_g: f.carbsG,
      fat_g: f.fatG,
      fiber_g: f.fiberG,
      sugar_g: f.sugarG,
      salt_g: f.saltG,
      data_quality: "user",
    })
    .select("id")
    .single();
  if (error) {
    console.error("createUserFood", error.message);
    return { ok: false, message: "Speichern fehlgeschlagen." };
  }
  if (f.portion) await user.supabase.from("food_portions").insert({ food_id: data.id, label: f.portion.label, unit: "portion", grams: f.portion.grams, is_estimate: false });
  const { data: row } = await user.supabase.from("foods").select(FOOD_SELECT).eq("id", data.id).single();
  return { ok: true, food: rowToFood(row as FoodRow) };
}

/** Eigenes Lebensmittel ändern. Bereits eingetragene Mahlzeiten bleiben unverändert (Snapshots). */
export async function updateUserFood(id: string, input: unknown): Promise<{ ok: true; food: FoodItem } | { ok: false; message: string }> {
  const { userFoodSchema } = await import("@/lib/validation/food");
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Ungültiges Lebensmittel." };
  const parsed = userFoodSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Angaben ungültig." };
  const f = parsed.data;
  if (f.barcode && !isValidBarcode(f.barcode)) return { ok: false, message: "Der Barcode ist ungültig (Prüfziffer)." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { data, error } = await user.supabase
    .from("foods")
    .update({ barcode: f.barcode, name: f.name, brand: f.brand || null, basis: f.basis, kcal: f.kcal, protein_g: f.proteinG, carbs_g: f.carbsG, fat_g: f.fatG, fiber_g: f.fiberG, sugar_g: f.sugarG, salt_g: f.saltG })
    .eq("id", id)
    .eq("owner_id", user.userId)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Speichern fehlgeschlagen." };
  await user.supabase.from("food_portions").delete().eq("food_id", id);
  if (f.portion) await user.supabase.from("food_portions").insert({ food_id: id, label: f.portion.label, unit: "portion", grams: f.portion.grams, is_estimate: false });
  const { data: row } = await user.supabase.from("foods").select(FOOD_SELECT).eq("id", id).single();
  revalidatePath("/nutrition", "layout");
  return { ok: true, food: rowToFood(row as FoodRow) };
}

/** Eigenes Lebensmittel löschen. Tagebucheinträge behalten Name und Werte (Verweis wird leer). */
export async function deleteUserFood(id: string): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Ungültiges Lebensmittel." };
  const user = await currentUser();
  if (!user) return { ok: false, message: "Bitte melde dich erneut an." };
  const { data, error } = await user.supabase.from("foods").delete().eq("id", id).eq("owner_id", user.userId).select("id");
  if (error || !data?.length) return { ok: false, message: "Löschen fehlgeschlagen." };
  await user.supabase.from("food_favorites").delete().eq("user_id", user.userId).eq("food_key", `food:${id}`);
  revalidatePath("/nutrition", "layout");
  return { ok: true };
}
