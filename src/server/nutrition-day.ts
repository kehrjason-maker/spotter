import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivityKind, ActivityLog } from "@/lib/domain/nutrition/activity";
import type { MealKcalTargets } from "@/lib/domain/nutrition/budget";
import { DEFAULT_NUTRITION_SETTINGS, type DayNote, type NutritionDayData, type NutritionSettings } from "@/lib/domain/nutrition/day-data";
import type { WaterLog } from "@/lib/domain/nutrition/water";
import { getDiaryEntries } from "@/server/food-queries";
import { getCurrentNutritionTarget } from "@/server/queries";

type Db = SupabaseClient;

export async function getNutritionSettings(db: Db, userId: string): Promise<NutritionSettings> {
  const { data } = await db.from("nutrition_preferences").select("add_burned_kcal, water_goal_ml, glass_ml, step_goal, meal_kcal_targets").eq("user_id", userId).maybeSingle();
  if (!data) return DEFAULT_NUTRITION_SETTINGS;
  return {
    addBurnedKcal: Boolean(data.add_burned_kcal),
    waterGoalMl: data.water_goal_ml ?? null,
    glassMl: data.glass_ml ?? 250,
    stepGoal: data.step_goal ?? null,
    mealKcalTargets: (data.meal_kcal_targets as MealKcalTargets | null) ?? null,
  };
}

export async function getWater(db: Db, userId: string, date: string): Promise<WaterLog[]> {
  const { data } = await db.from("water_logs").select("id, logged_date, amount_ml, created_at").eq("user_id", userId).eq("logged_date", date).order("created_at");
  return (data ?? []).map((r) => ({ id: r.id, date: r.logged_date, amountMl: r.amount_ml, createdAt: r.created_at }));
}

export async function getActivities(db: Db, userId: string, date: string): Promise<ActivityLog[]> {
  const { data } = await db
    .from("activity_logs")
    .select("id, logged_date, kind, label, duration_min, distance_km, steps, kcal, kcal_method")
    .eq("user_id", userId)
    .eq("logged_date", date)
    .order("created_at");
  return (data ?? []).map((r) => ({
    id: r.id,
    date: r.logged_date,
    kind: r.kind as ActivityKind,
    label: r.label,
    durationMin: r.duration_min,
    distanceKm: r.distance_km === null ? null : Number(r.distance_km),
    steps: r.steps,
    kcal: r.kcal === null ? null : Number(r.kcal),
    kcalMethod: r.kcal_method,
  }));
}

export async function getDayNote(db: Db, userId: string, date: string): Promise<DayNote | null> {
  const { data } = await db.from("day_notes").select("note_date, body, wellbeing, hunger, energy, digestion").eq("user_id", userId).eq("note_date", date).maybeSingle();
  return data ? { date: data.note_date, body: data.body, wellbeing: data.wellbeing, hunger: data.hunger, energy: data.energy, digestion: data.digestion } : null;
}

/** Letzte Messung bis einschließlich `date` (gleiche Tabelle wie der Fortschritt-Tab). */
export async function getLatestWeight(db: Db, userId: string, date: string): Promise<{ kg: number; date: string } | null> {
  const { data } = await db.from("weight_logs").select("weight_kg, measured_on").eq("user_id", userId).lte("measured_on", date).order("measured_on", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data ? { kg: Number(data.weight_kg), date: data.measured_on } : null;
}

export async function getTargetWeight(db: Db, userId: string): Promise<number | null> {
  const { data } = await db.from("user_goals").select("target_weight_kg").eq("user_id", userId).eq("is_active", true).maybeSingle();
  return data?.target_weight_kg ? Number(data.target_weight_kg) : null;
}

/** Alle Daten eines Ernährungstags parallel. */
export async function loadNutritionDay(db: Db, userId: string, date: string, today: string): Promise<NutritionDayData> {
  const [entries, target, settings, water, activities, note, weight, targetWeightKg] = await Promise.all([
    getDiaryEntries(db, userId, date, date),
    getCurrentNutritionTarget(db, userId, date),
    getNutritionSettings(db, userId),
    getWater(db, userId, date),
    getActivities(db, userId, date),
    getDayNote(db, userId, date),
    getLatestWeight(db, userId, date),
    getTargetWeight(db, userId),
  ]);
  return {
    date,
    today,
    entries,
    target: target ? { kcal: target.kcal, proteinG: target.protein_g, carbsG: target.carbs_g, fatG: target.fat_g, fiberG: target.fiber_g, waterMl: target.water_ml } : null,
    settings,
    water,
    activities,
    note,
    weight,
    targetWeightKg,
  };
}
