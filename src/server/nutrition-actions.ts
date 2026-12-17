"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ACTIVITY_KINDS, ACTIVITY_LIMITS } from "@/lib/domain/nutrition/activity";
import { MEAL_TARGET_LIMITS, cleanMealTargets, validateMealTargets } from "@/lib/domain/nutrition/budget";
import type { NutritionDayData, NutritionSettings } from "@/lib/domain/nutrition/day-data";
import type { FoodItem } from "@/lib/domain/nutrition/diary";
import { SEARCH_HISTORY_LIMIT, historyQuery } from "@/lib/domain/nutrition/food-ranking";
import { WATER_LIMITS } from "@/lib/domain/nutrition/water";
import { addDays, todayInZone } from "@/lib/dates";
import { currentUser } from "@/server/auth";
import { getNutritionSettings, loadNutritionDay } from "@/server/nutrition-day";

type Result<T = object> = ({ ok: true } & T) | { ok: false; message: string };
const AUTH = { ok: false as const, message: "Bitte melde dich erneut an." };
const FAILED = { ok: false as const, message: "Speichern fehlgeschlagen. Bitte erneut versuchen." };
const date = z.iso.date();

function refresh() {
  revalidatePath("/nutrition", "layout");
  revalidatePath("/today");
}

async function userToday(user: NonNullable<Awaited<ReturnType<typeof currentUser>>>) {
  const { data } = await user.supabase.from("profiles").select("timezone").eq("id", user.userId).single();
  return todayInZone(data?.timezone ?? "Europe/Berlin");
}

/** Datum für Einträge: höchstens eine Woche voraus (Vorplanen), höchstens 5 Jahre zurück. */
function allowedDate(d: string, today: string) {
  return d <= addDays(today, 7) && d >= addDays(today, -365 * 5);
}

// ───────────── Tag laden ─────────────

export async function getNutritionDay(day: string): Promise<Result<{ day: NutritionDayData }>> {
  if (!date.safeParse(day).success) return { ok: false, message: "Ungültiges Datum." };
  const user = await currentUser();
  if (!user) return AUTH;
  try {
    return { ok: true, day: await loadNutritionDay(user.supabase, user.userId, day, await userToday(user)) };
  } catch {
    return { ok: false, message: "Daten konnten nicht geladen werden." };
  }
}

// ───────────── Einstellungen ─────────────

const settingsSchema = z
  .object({
    addBurnedKcal: z.boolean(),
    waterGoalMl: z.number().int().min(WATER_LIMITS.minGoal).max(WATER_LIMITS.maxGoal).nullable(),
    glassMl: z.number().int().min(WATER_LIMITS.minGlass).max(WATER_LIMITS.maxGlass),
    stepGoal: z.number().int().min(500).max(100000).nullable(),
    mealKcalTargets: z.record(z.enum(["breakfast", "lunch", "dinner", "snack"]), z.number().min(MEAL_TARGET_LIMITS.min).max(MEAL_TARGET_LIMITS.max).nullable()).nullable(),
  })
  .partial();

export async function saveNutritionSettings(input: Partial<NutritionSettings>): Promise<Result<{ settings: NutritionSettings }>> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Angaben ungültig." };
  const user = await currentUser();
  if (!user) return AUTH;
  const p = parsed.data;
  const row: Record<string, unknown> = { user_id: user.userId };
  if (p.addBurnedKcal !== undefined) row.add_burned_kcal = p.addBurnedKcal;
  if (p.waterGoalMl !== undefined) row.water_goal_ml = p.waterGoalMl;
  if (p.glassMl !== undefined) row.glass_ml = p.glassMl;
  if (p.stepGoal !== undefined) row.step_goal = p.stepGoal;
  if (p.mealKcalTargets !== undefined) {
    const problem = p.mealKcalTargets ? validateMealTargets(p.mealKcalTargets, null) : null;
    if (problem) return { ok: false, message: problem };
    row.meal_kcal_targets = p.mealKcalTargets ? cleanMealTargets(p.mealKcalTargets) : null;
  }
  const { error } = await user.supabase.from("nutrition_preferences").upsert(row, { onConflict: "user_id" });
  if (error) return FAILED;
  refresh();
  return { ok: true, settings: await getNutritionSettings(user.supabase, user.userId) };
}

// ───────────── Suchverlauf ─────────────

export async function getSearchHistory(): Promise<string[]> {
  const user = await currentUser();
  if (!user) return [];
  const { data } = await user.supabase.from("food_search_history").select("query").eq("user_id", user.userId).order("used_at", { ascending: false }).limit(SEARCH_HISTORY_LIMIT);
  return (data ?? []).map((r) => r.query as string);
}

/** Merkt sich einen Suchbegriff (gleicher Begriff = ein Eintrag, nach vorn). Hält die Liste kurz. */
export async function recordSearch(raw: string): Promise<void> {
  const q = historyQuery(String(raw ?? ""));
  if (!q) return;
  const user = await currentUser();
  if (!user) return;
  await user.supabase.from("food_search_history").upsert({ user_id: user.userId, query: q.query, norm: q.norm, used_at: new Date().toISOString() }, { onConflict: "user_id,norm" });
  const { data } = await user.supabase.from("food_search_history").select("id").eq("user_id", user.userId).order("used_at", { ascending: false }).range(SEARCH_HISTORY_LIMIT * 2, SEARCH_HISTORY_LIMIT * 2 + 50);
  if (data?.length) await user.supabase.from("food_search_history").delete().in("id", data.map((r) => r.id));
}

export async function removeSearch(raw: string): Promise<void> {
  const q = historyQuery(String(raw ?? ""));
  const user = await currentUser();
  if (!q || !user) return;
  await user.supabase.from("food_search_history").delete().eq("user_id", user.userId).eq("norm", q.norm);
}

// ───────────── Favoriten ─────────────

const foodSnapshot = z.object({
  id: z.uuid().nullable(),
  name: z.string().min(1).max(200),
  brand: z.string().max(200).nullable(),
  barcode: z.string().max(20).nullable(),
  basis: z.enum(["100g", "100ml"]),
  per100: z.object({
    kcal: z.number().nullable(),
    proteinG: z.number().nullable(),
    carbsG: z.number().nullable(),
    fatG: z.number().nullable(),
    fiberG: z.number().nullable(),
    sugarG: z.number().nullable(),
    saturatedFatG: z.number().nullable(),
    saltG: z.number().nullable(),
  }),
  portions: z.array(z.object({ label: z.string().min(1).max(120), grams: z.number().positive().max(5000), estimated: z.boolean() })).max(12),
  source: z.enum(["open_food_facts", "user", "spotter_curated"]),
  quality: z.enum(["verified", "unverified", "incomplete", "user"]),
});

export async function listFavorites(): Promise<{ key: string; food: FoodItem }[]> {
  const user = await currentUser();
  if (!user) return [];
  const { data } = await user.supabase.from("food_favorites").select("food_key, food").eq("user_id", user.userId).order("created_at", { ascending: false }).limit(200);
  return (data ?? []).flatMap((r) => {
    const f = foodSnapshot.safeParse(r.food);
    return f.success ? [{ key: r.food_key as string, food: f.data as FoodItem }] : [];
  });
}

export async function setFavorite(key: string, food: FoodItem | null, on: boolean): Promise<Result> {
  if (typeof key !== "string" || key.length < 3 || key.length > 140) return { ok: false, message: "Ungültiges Lebensmittel." };
  const user = await currentUser();
  if (!user) return AUTH;
  if (!on) {
    const { error } = await user.supabase.from("food_favorites").delete().eq("user_id", user.userId).eq("food_key", key);
    return error ? FAILED : { ok: true };
  }
  const f = foodSnapshot.safeParse(food);
  if (!f.success) return { ok: false, message: "Ungültiges Lebensmittel." };
  const { error } = await user.supabase.from("food_favorites").upsert({ user_id: user.userId, food_key: key, food: f.data }, { onConflict: "user_id,food_key" });
  return error ? FAILED : { ok: true };
}

// ───────────── Wasser ─────────────

const waterMl = z.number().int().min(WATER_LIMITS.minEntry).max(WATER_LIMITS.maxEntry);

export async function addWater(day: string, ml: number): Promise<Result<{ id: string; createdAt: string }>> {
  const user = await currentUser();
  if (!user) return AUTH;
  if (!date.safeParse(day).success || !waterMl.safeParse(ml).success) return { ok: false, message: "Ungültige Menge." };
  if (!allowedDate(day, await userToday(user))) return { ok: false, message: "Ungültiges Datum." };
  const { data, error } = await user.supabase.from("water_logs").insert({ user_id: user.userId, logged_date: day, amount_ml: ml }).select("id, created_at").single();
  if (error) return FAILED;
  refresh();
  return { ok: true, id: data.id, createdAt: data.created_at };
}

export async function updateWater(id: string, ml: number): Promise<Result> {
  const user = await currentUser();
  if (!user) return AUTH;
  if (!z.uuid().safeParse(id).success || !waterMl.safeParse(ml).success) return { ok: false, message: "Ungültige Menge." };
  const { error } = await user.supabase.from("water_logs").update({ amount_ml: ml }).eq("id", id).eq("user_id", user.userId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function deleteWater(id: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return AUTH;
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Ungültiger Eintrag." };
  const { error } = await user.supabase.from("water_logs").delete().eq("id", id).eq("user_id", user.userId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

// ───────────── Aktivitäten ─────────────

const activitySchema = z.object({
  id: z.uuid(),
  date,
  kind: z.enum(ACTIVITY_KINDS),
  label: z.string().max(ACTIVITY_LIMITS.maxLabel).nullable(),
  durationMin: z.number().int().min(1).max(ACTIVITY_LIMITS.maxMinutes).nullable(),
  distanceKm: z.number().positive().max(ACTIVITY_LIMITS.maxKm).nullable(),
  steps: z.number().int().min(1).max(ACTIVITY_LIMITS.maxSteps).nullable(),
  kcal: z.number().min(0).max(ACTIVITY_LIMITS.maxKcal).nullable(),
  kcalMethod: z.enum(["user", "met"]).nullable(),
});

/** Anlegen oder ändern (gleiche ID = derselbe Eintrag, auch bei doppeltem Absenden). */
export async function saveActivity(input: unknown): Promise<Result> {
  const parsed = activitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Angaben ungültig." };
  const a = parsed.data;
  if ((a.kcal === null) !== (a.kcalMethod === null)) return { ok: false, message: "Angaben ungültig." };
  const user = await currentUser();
  if (!user) return AUTH;
  if (!allowedDate(a.date, await userToday(user))) return { ok: false, message: "Ungültiges Datum." };
  const { error } = await user.supabase.from("activity_logs").upsert(
    { id: a.id, user_id: user.userId, logged_date: a.date, kind: a.kind, label: a.label, duration_min: a.durationMin, distance_km: a.distanceKm, steps: a.steps, kcal: a.kcal, kcal_method: a.kcalMethod },
    { onConflict: "id" },
  );
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function deleteActivity(id: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return AUTH;
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Ungültiger Eintrag." };
  const { error } = await user.supabase.from("activity_logs").delete().eq("id", id).eq("user_id", user.userId);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

// ───────────── Tagesnotizen ─────────────

const rating = z.number().int().min(1).max(5).nullable();
const noteSchema = z.object({ date, body: z.string().max(2000).nullable(), wellbeing: rating, hunger: rating, energy: rating, digestion: rating });

export async function saveDayNote(input: unknown): Promise<Result> {
  const parsed = noteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Angaben ungültig." };
  const n = parsed.data;
  const user = await currentUser();
  if (!user) return AUTH;
  if (!allowedDate(n.date, await userToday(user))) return { ok: false, message: "Ungültiges Datum." };
  const body = n.body?.trim() || null;
  if (!body && n.wellbeing === null && n.hunger === null && n.energy === null && n.digestion === null) return deleteDayNote(n.date);
  const { error } = await user.supabase
    .from("day_notes")
    .upsert({ user_id: user.userId, note_date: n.date, body, wellbeing: n.wellbeing, hunger: n.hunger, energy: n.energy, digestion: n.digestion }, { onConflict: "user_id,note_date" });
  if (error) return FAILED;
  refresh();
  return { ok: true };
}

export async function deleteDayNote(day: string): Promise<Result> {
  const user = await currentUser();
  if (!user) return AUTH;
  if (!date.safeParse(day).success) return { ok: false, message: "Ungültiges Datum." };
  const { error } = await user.supabase.from("day_notes").delete().eq("user_id", user.userId).eq("note_date", day);
  if (error) return FAILED;
  refresh();
  return { ok: true };
}
