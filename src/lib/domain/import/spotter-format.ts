/**
 * Spotter-Planformat (Export-Datei und Snapshot einer Freigabe).
 *
 * Enthält bewusst nur den Trainingsplan: keine Trainingsgewichte, Körperdaten, Trainingshistorie
 * oder Kontoangaben. Übungsnotizen nur, wenn der Nutzer das beim Teilen ausdrücklich wählt.
 */
import { z } from "zod";
import { cleanText, IMPORT_LIMITS, type ImportedPlan } from "./types";

export const SPOTTER_PLAN_FORMAT = "spotter-plan";

const exercise = z.object({
  exerciseId: z.string().max(80),
  name: z.string().max(120).optional(),
  sets: z.number().int().min(1).max(10),
  repMin: z.number().int().min(1).max(100),
  repMax: z.number().int().min(1).max(100),
  targetRir: z.number().min(0).max(5).nullable(),
  restSeconds: z.number().int().min(0).max(900),
  warmupSets: z.number().int().min(0).max(6),
  supersetGroup: z.string().max(64).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export const spotterPlanSchema = z.object({
  format: z.literal(SPOTTER_PLAN_FORMAT),
  version: z.literal(1),
  name: z.string().min(1).max(80),
  days: z
    .array(
      z.object({
        name: z.string().max(40),
        weekday: z.number().int().min(0).max(6).nullable(),
        exercises: z.array(exercise).max(IMPORT_LIMITS.maxExercisesPerDay),
      }),
    )
    .min(1)
    .max(IMPORT_LIMITS.maxDays),
});
export type SpotterPlanFile = z.infer<typeof spotterPlanSchema>;

export interface PlanRowLike {
  name: string;
  weekday: number | null;
  planned_exercises: {
    exercise_id: string;
    sets: number;
    rep_min: number;
    rep_max: number;
    target_rir: number | string | null;
    rest_seconds: number;
    warmup_sets: number;
    superset_group: string | null;
    notes: string | null;
  }[];
}

/** Gespeicherten Plan in das teilbare Format überführen (ohne persönliche Daten). */
export function toSpotterPlan(name: string, days: PlanRowLike[], opts: { includeNotes: boolean; names?: (id: string) => string | undefined }): SpotterPlanFile {
  return {
    format: SPOTTER_PLAN_FORMAT,
    version: 1,
    name: cleanText(name, 80) || "Trainingsplan",
    days: days.slice(0, IMPORT_LIMITS.maxDays).map((d) => ({
      name: cleanText(d.name, 40),
      weekday: d.weekday,
      exercises: d.planned_exercises.slice(0, IMPORT_LIMITS.maxExercisesPerDay).map((e) => ({
        exerciseId: e.exercise_id,
        ...(opts.names?.(e.exercise_id) ? { name: opts.names(e.exercise_id) } : {}),
        sets: e.sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        targetRir: e.target_rir === null ? null : Number(e.target_rir),
        restSeconds: e.rest_seconds,
        warmupSets: e.warmup_sets,
        supersetGroup: e.superset_group,
        notes: opts.includeNotes && e.notes ? cleanText(e.notes, IMPORT_LIMITS.maxNoteChars) : null,
      })),
    })),
  };
}

export function spotterPlanToImported(p: SpotterPlanFile, source: "spotter" | "json"): ImportedPlan {
  return {
    source,
    name: p.name,
    days: p.days.map((d) => ({
      name: d.name || null,
      weekday: d.weekday,
      exercises: d.exercises.map((e) => ({
        name: cleanText(e.name ?? e.exerciseId, IMPORT_LIMITS.maxNameChars),
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        rir: e.targetRir,
        rpe: null,
        restSeconds: e.restSeconds,
        notes: e.notes ?? null,
        supersetKey: e.supersetGroup ?? null,
        weightKg: null,
        warmupSets: e.warmupSets,
        dropSets: 0,
        failureSets: 0,
        durationSeconds: null,
      })),
    })),
    notes: [],
    unavailable: ["Trainingsgewichte (werden beim Teilen nie veröffentlicht)"],
  };
}
