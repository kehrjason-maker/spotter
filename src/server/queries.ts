import "server-only";
import { cache } from "react";
import { lineageResolver, mapSessionsToDays, type DayLineageEdge, type DayOverride } from "@/lib/domain/training/week";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, startOfDayInZone } from "@/lib/dates";

type Db = SupabaseClient;

export interface ProfileRow {
  id: string;
  display_name: string | null;
  birth_year: number | null;
  sex: "male" | "female" | null;
  height_cm: number | null;
  body_fat_pct: number | null;
  activity_level: string | null;
  avg_daily_steps: number | null;
  timezone: string;
  theme: string;
  onboarding_completed_at: string | null;
}

async function getProfileUncached(db: Db, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await db.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data as ProfileRow | null;
}

export interface PlannedExerciseRow {
  id: string;
  position: number;
  exercise_id: string;
  target_muscle: string | null;
  is_priority: boolean;
  sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
  rest_seconds: number;
  warmup_sets: number;
  superset_group?: string | null;
  notes: string | null;
  set_style?: "straight" | "dropset";
  start_weight_kg?: number | null;
}
export interface TrainingDayRow {
  id: string;
  position: number;
  name: string;
  kind: string;
  weekday: number | null;
  notes?: string | null;
  planned_exercises: PlannedExerciseRow[];
}
export interface ActivePlan {
  id: string;
  name: string;
  source: string;
  created_at: string;
  updated_at?: string;
  is_active?: boolean;
  archived_at?: string | null;
  version: {
    id: string;
    /** Interne Versionsnummer (jede Bearbeitung legt eine neue an, Trainings behalten ihre Version). */
    version: number;
    split: string;
    style: string;
    rationale: string[];
    volume: { muscle: string; directSets: number; effectiveSets: number; frequency: number; targetSets: number }[] | null;
    issues: { severity: string; code: string; message: string }[];
    generator_input: Record<string, unknown> | null;
    training_days: TrainingDayRow[];
  };
}

const VERSION_SELECT =
  "id, version, split, style, rationale, volume, issues, generator_input, training_days(id, position, name, kind, weekday, notes, planned_exercises(id, position, exercise_id, target_muscle, is_priority, sets, rep_min, rep_max, target_rir, rest_seconds, warmup_sets, superset_group, notes, set_style, start_weight_kg))";

interface PlanRow {
  id: string;
  name: string;
  source: string;
  created_at: string;
  updated_at?: string;
  is_active?: boolean;
  archived_at?: string | null;
  current_version: number;
}

async function loadPlanVersion(db: Db, plan: PlanRow): Promise<ActivePlan> {
  const { data: version, error: vErr } = await db.from("training_plan_versions").select(VERSION_SELECT).eq("plan_id", plan.id).eq("version", plan.current_version).single();
  if (vErr) throw vErr;
  return toPlan(plan, version);
}

function toPlan(plan: PlanRow, version: { training_days?: unknown }): ActivePlan {
  const days = ((version.training_days ?? []) as TrainingDayRow[])
    .sort((a, b) => a.position - b.position)
    .map((d) => ({ ...d, planned_exercises: [...d.planned_exercises].sort((a, b) => a.position - b.position) }));
  return {
    id: plan.id,
    name: plan.name,
    source: plan.source,
    created_at: plan.created_at,
    updated_at: plan.updated_at,
    is_active: plan.is_active,
    archived_at: plan.archived_at ?? null,
    version: { ...(version as unknown as ActivePlan["version"]), training_days: days },
  };
}

async function getActivePlanUncached(db: Db, userId: string): Promise<ActivePlan | null> {
  const { data: plan, error } = await db
    .from("training_plans")
    .select("id, name, source, created_at, updated_at, is_active, archived_at, current_version")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw error;
  if (!plan) return null;
  return loadPlanVersion(db, plan as PlanRow);
}

/** Beliebiger eigener Plan in seiner aktuellen Version (Vorschau, Bearbeiten). */
export async function getPlanById(db: Db, userId: string, planId: string): Promise<ActivePlan | null> {
  const { data: plan, error } = await db
    .from("training_plans")
    .select("id, name, source, created_at, updated_at, is_active, archived_at, current_version")
    .eq("user_id", userId)
    .eq("id", planId)
    .maybeSingle();
  if (error) throw error;
  if (!plan) return null;
  return loadPlanVersion(db, plan as PlanRow);
}

/** Anzahl gespeicherter, nicht aktiver und nicht archivierter Pläne. */
export async function countSavedPlans(db: Db, userId: string): Promise<number> {
  const { count, error } = await db
    .from("training_plans")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("is_active", false)
    .is("archived_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Alle eigenen Pläne mit aktueller Version (für „Meine Pläne“). Aktiver Plan zuerst, dann neueste. */
export async function getPlanLibrary(db: Db, userId: string): Promise<ActivePlan[]> {
  const { data, error } = await db
    .from("training_plans")
    .select("id, name, source, created_at, updated_at, is_active, archived_at, current_version")
    .eq("user_id", userId)
    .order("is_active", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  const plans = (data ?? []) as PlanRow[];
  if (!plans.length) return [];
  // Eine Abfrage für die jeweils aktuelle Version aller Pläne (statt einer je Plan).
  const { data: versions, error: vErr } = await db
    .from("training_plan_versions")
    .select(`plan_id, ${VERSION_SELECT}`)
    .or(plans.map((p) => `and(plan_id.eq.${p.id},version.eq.${p.current_version})`).join(","));
  if (vErr) throw vErr;
  const byPlan = new Map((versions ?? []).map((v) => [(v as unknown as { plan_id: string }).plan_id, v]));
  return plans
    .filter((p) => byPlan.has(p.id))
    .map((p) => toPlan(p, byPlan.get(p.id)!));
}

export interface NutritionTargetRow {
  id: string;
  effective_from: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  water_ml: number | null;
  method: string;
  explanation: Record<string, unknown>;
  created_at: string;
}

async function getCurrentNutritionTargetUncached(db: Db, userId: string, today: string): Promise<NutritionTargetRow | null> {
  const { data, error } = await db
    .from("nutrition_targets")
    .select("*")
    .eq("user_id", userId)
    .lte("effective_from", today)
    .order("effective_from", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as NutritionTargetRow | null;
}

export interface WeightLogRow {
  id: string;
  measured_on: string;
  weight_kg: number;
  source: string;
}

export async function getWeightLogs(db: Db, userId: string, sinceDate: string): Promise<WeightLogRow[]> {
  const { data, error } = await db
    .from("weight_logs")
    .select("id, measured_on, weight_kg, source")
    .eq("user_id", userId)
    .gte("measured_on", sinceDate)
    .order("measured_on", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, weight_kg: Number(r.weight_kg) }));
}

export interface DayFoodTotals {
  entries: number;
  kcal: number;
  proteinG: number;
  missingKcal: number;
  missingProtein: number;
}

export async function getFoodTotals(db: Db, userId: string, date: string): Promise<DayFoodTotals> {
  const { data, error } = await db
    .from("food_logs")
    .select("kcal, protein_g")
    .eq("user_id", userId)
    .eq("logged_date", date)
    .is("deleted_at", null);
  if (error) throw error;
  const rows = data ?? [];
  return {
    entries: rows.length,
    kcal: rows.reduce((s, r) => s + (r.kcal === null ? 0 : Number(r.kcal)), 0),
    proteinG: rows.reduce((s, r) => s + (r.protein_g === null ? 0 : Number(r.protein_g)), 0),
    missingKcal: rows.filter((r) => r.kcal === null).length,
    missingProtein: rows.filter((r) => r.protein_g === null).length,
  };
}

/**
 * Einheiten zwischen zwei Kalendertagen (Ende exklusiv). Begonnene Einheiten zählen nach ihrem
 * Startzeitpunkt in der Zeitzone des Nutzers, geplante ohne Start nach ihrem Termin.
 */
export async function getSessionsBetween(db: Db, userId: string, from: string, toExclusive: string, timeZone = "UTC") {
  const fromTs = startOfDayInZone(from, timeZone);
  const toTs = startOfDayInZone(toExclusive, timeZone);
  const { data, error } = await db
    .from("workout_sessions")
    .select("id, name, training_day_id, is_spontaneous, status, scheduled_date, started_at, finished_at, completion_ratio, finalized_at")
    .eq("user_id", userId)
    .or(`and(started_at.is.null,scheduled_date.gte.${from},scheduled_date.lt.${toExclusive}),and(started_at.gte.${fromTs},started_at.lt.${toTs})`);
  if (error) throw error;
  return data ?? [];
}

export async function getActiveGoal(db: Db, userId: string) {
  const { data, error } = await db.from("user_goals").select("*").eq("user_id", userId).eq("is_active", true).maybeSingle();
  if (error) throw error;
  return data as { primary_goal: string; secondary_goal: string | null; rate_preference: string } | null;
}

/**
 * Einheiten und Wochenänderungen (Überspringen/Verschieben) der Woche ab `monday`.
 * Einheiten früherer Planversionen zählen für den fortführenden Tag (Planänderung mitten in der Woche).
 */
async function getWeekUncached(db: Db, userId: string, monday: string, timeZone: string) {
  const [sessions, overrides, edges, last] = await Promise.all([
    getSessionsBetween(db, userId, monday, addDays(monday, 7), timeZone),
    getDayOverrides(db, userId, monday),
    db
      .from("training_days")
      .select("id, continues_day_id, training_plan_versions!inner(created_at)")
      .eq("user_id", userId)
      .not("continues_day_id", "is", null),
    // Zuletzt trainierte Plan-Einheit (auch frühere Wochen): Grundlage der Rotation flexibler Tage.
    // Abgebrochene Einheiten zählen nicht, sonst rückt die Rotation ohne Training weiter.
    db
      .from("workout_sessions")
      .select("training_day_id")
      .eq("user_id", userId)
      .eq("is_spontaneous", false)
      .in("status", ["completed", "partial"])
      .not("training_day_id", "is", null)
      .not("finalized_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (edges.error) throw edges.error;
  if (last.error) throw last.error;
  const ordered = ((edges.data ?? []) as unknown as (DayLineageEdge & { training_plan_versions: { created_at: string } })[]).sort((a, b) =>
    a.training_plan_versions.created_at.localeCompare(b.training_plan_versions.created_at),
  );
  const resolve = lineageResolver(ordered);
  return {
    sessions: mapSessionsToDays(sessions, resolve),
    overrides,
    lastPlanDayId: last.data?.training_day_id ? resolve(last.data.training_day_id) : null,
  };
}

/** Überspringen/Verschieben von Trainingstagen in der Woche ab `monday`. */
export async function getDayOverrides(db: Db, userId: string, monday: string): Promise<DayOverride[]> {
  const { data, error } = await db.from("training_day_overrides").select("training_day_id, action, moved_to").eq("user_id", userId).eq("week_start", monday);
  if (error) throw error;
  return (data ?? []).map((r) => ({ trainingDayId: r.training_day_id, action: r.action as DayOverride["action"], movedTo: r.moved_to }));
}

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getProfile = cache(getProfileUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getActivePlan = cache(getActivePlanUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getCurrentNutritionTarget = cache(getCurrentNutritionTargetUncached);

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getWeek = cache(getWeekUncached);
