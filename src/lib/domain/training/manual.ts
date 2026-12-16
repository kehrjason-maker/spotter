/**
 * Manuell erstellte Pläne: gleiche Berechnung (Dauer, Volumen) und Prüfung wie
 * generierte Pläne. Persönliche Entscheidungen des Nutzers (Equipment, Zeitbudget,
 * Einschränkungen) werden als Hinweis gezeigt statt blockiert.
 */
import { getExercise } from "../exercises/catalog";
import type { Equipment, Joint } from "../exercises/types";
import { PRIORITY_GROUP_MUSCLES, type Muscle, type PriorityGroup } from "../muscles";
import { estimateDayMinutes, estimateExerciseMinutes } from "./generator";
import { validatePlan } from "./validate";
import { computeVolume } from "./volume";
import type { DayKind, MuscleVolume, PlanIssue, PlannedDay, PlannedExercise } from "./types";

export const MANUAL_LIMITS = { maxDays: 7, maxExercisesPerDay: 15, maxSets: 10, maxReps: 50 } as const;

export interface ManualExercise {
  exerciseId: string;
  sets: number;
  repMin: number;
  repMax: number;
  targetRir: number;
  restSeconds: number;
  warmupSets: number;
  /** Gleiche ID = Supersatz (direkt aufeinanderfolgend) */
  supersetGroup?: string | null;
  /** Beim Bearbeiten eines bestehenden Plans übernommen (sonst aus den Prioritäten berechnet). */
  isPriority?: boolean;
  notes?: string | null;
  setStyle?: "straight" | "dropset";
  startWeightKg?: number | null;
}

export interface ManualDay {
  /** Trainingstag des bisherigen Plans, den dieser Tag fortführt (beim Anpassen des aktiven Plans). */
  continuesDayId?: string | null;
  name: string;
  /** 0 = Montag … 6 = Sonntag, null = flexibel */
  weekday: number | null;
  exercises: ManualExercise[];
}

export interface ManualContext {
  equipment: Equipment[];
  /** Fitnessstudio: Ausstattung angenommen, nicht einzeln bekannt (siehe availableEquipment). */
  equipmentAssumed?: boolean;
  sessionMinutes: number;
  limitations: Joint[];
  excludedExerciseIds: string[];
  priorities: PriorityGroup[];
}

export interface ManualPlanResult {
  days: PlannedDay[];
  volume: MuscleVolume[];
  issues: PlanIssue[];
}

/** Nutzerentscheidungen: Hinweis statt Fehler. */
const ADVISORY = new Set(["missing_equipment", "over_time_budget", "limitation_conflict", "excluded_exercise"]);

/** Sinnvolle Startwerte, wenn eine Übung hinzugefügt wird. */
export function defaultPrescription(exerciseId: string): Omit<ManualExercise, "exerciseId"> {
  const ex = getExercise(exerciseId);
  const compound = ex?.mechanics === "compound";
  const [repMin, repMax] = ex?.repOverride ?? (compound ? [6, 10] : [10, 15]);
  return { sets: 3, repMin, repMax, targetRir: 2, restSeconds: compound ? 150 : 90, warmupSets: compound ? 1 : 0 };
}

export function buildManualPlan(input: ManualDay[], ctx: ManualContext): ManualPlanResult {
  const priorityMuscles = new Set<Muscle>(ctx.priorities.flatMap((g) => PRIORITY_GROUP_MUSCLES[g]));
  const days: PlannedDay[] = input.map((d, i) => {
    const exercises: PlannedExercise[] = d.exercises.map((e) => {
      const ex = getExercise(e.exerciseId);
      const target = ex?.primary[0] ?? null;
      return {
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        targetRir: e.targetRir,
        restSeconds: e.restSeconds,
        warmupSets: e.warmupSets,
        supersetGroup: e.supersetGroup ?? null,
        targetMuscle: target as Muscle,
        isPriority: e.isPriority ?? (target !== null && priorityMuscles.has(target)),
        estimatedMinutes: ex ? estimateExerciseMinutes(ex, e) : 0,
      };
    });
    return {
      key: `d${i}`,
      name: d.name.trim() || `Tag ${i + 1}`,
      kind: "custom" as DayKind,
      weekday: d.weekday,
      exercises,
      estimatedMinutes: estimateDayMinutes(exercises),
    };
  });
  const volume = computeVolume(days);
  const issues: PlanIssue[] = validatePlan(
    { days, volume },
    {
      experience: "intermediate",
      primaryGoal: "muscle_gain",
      daysPerWeek: days.length,
      sessionMinutes: ctx.sessionMinutes,
      equipment: ctx.equipment,
      limitations: ctx.limitations,
      excludedExerciseIds: ctx.excludedExerciseIds,
    },
  ).map((i) => (ADVISORY.has(i.code) ? { ...i, severity: "warning" as const } : i));

  if (input.length > MANUAL_LIMITS.maxDays) issues.push({ severity: "error", code: "too_many_days", message: `Höchstens ${MANUAL_LIMITS.maxDays} Trainingstage.` });
  const weekdays = input.map((d) => d.weekday).filter((w): w is number => w !== null);
  if (new Set(weekdays).size !== weekdays.length) issues.push({ severity: "error", code: "duplicate_weekday", message: "Zwei Trainingstage liegen auf demselben Wochentag." });
  for (const [dayIndex, d] of days.entries()) {
    if (d.exercises.length > MANUAL_LIMITS.maxExercisesPerDay)
      issues.push({ severity: "error", dayIndex, code: "too_many_exercises", message: `${d.name}: höchstens ${MANUAL_LIMITS.maxExercisesPerDay} Übungen.` });
  }
  // Muskel ohne Training ist bei eigenen Plänen oft gewollt (z. B. Split mit Schwerpunkt) – bleibt Hinweis.
  return { days, volume, issues };
}
