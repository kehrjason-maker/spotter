import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detectPlanChanges, type PlanChange, type PlanDayExercise, type TrainedExercise } from "@/lib/domain/training/adopt";
import { getActivePlan, type ActivePlan, type PlannedExerciseRow, type TrainingDayRow } from "@/server/queries";
import type { SessionDetail } from "@/server/workout-queries";

type Db = SupabaseClient;

export interface AdoptContext {
  plan: ActivePlan;
  day: TrainingDayRow;
  planExercises: PlanDayExercise[];
  trained: TrainedExercise[];
  changes: PlanChange[];
}

export const toPlanDayExercise = (p: PlannedExerciseRow): PlanDayExercise => ({
  id: p.id,
  exerciseId: p.exercise_id,
  sets: p.sets,
  repMin: p.rep_min,
  repMax: p.rep_max,
  targetRir: p.target_rir === null ? null : Number(p.target_rir),
  restSeconds: p.rest_seconds,
  warmupSets: p.warmup_sets,
  supersetGroup: p.superset_group ?? null,
  targetMuscle: p.target_muscle,
  isPriority: p.is_priority,
  notes: p.notes,
  setStyle: p.set_style ?? "straight",
  startWeightKg: p.start_weight_kg ?? null,
});

/**
 * Unterschiede zwischen einem ausgewerteten Plan-Training und seinem Tag im aktiven Plan.
 * Nur für Trainings der aktuellen Planversion; nach dem Übernehmen (neue Version) wird
 * dasselbe Training nicht erneut angeboten. null = nichts zu vergleichen.
 */
export async function getAdoptContext(db: Db, userId: string, s: SessionDetail): Promise<AdoptContext | null> {
  if (!s.finalized_at || s.is_spontaneous || !s.training_day_id) return null;
  const plan = await getActivePlan(db, userId);
  const day = plan?.version.training_days.find((d) => d.id === s.training_day_id);
  if (!plan || !day) return null;
  const planExercises = day.planned_exercises.map(toPlanDayExercise);
  const trained: TrainedExercise[] = s.exercises.map((e) => ({
    exerciseId: e.exercise_id,
    plannedExerciseId: e.planned_exercise_id,
    supersetGroup: e.superset_group,
    workingSets: e.sets.filter((x) => x.set_type !== "warmup").length,
  }));
  return { plan, day, planExercises, trained, changes: detectPlanChanges(planExercises, trained) };
}
