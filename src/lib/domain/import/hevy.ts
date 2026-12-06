/**
 * Hevy: offizielle öffentliche API (https://api.hevyapp.com/docs, Schlüssel unter
 * hevy.com/settings?developer, nur mit Hevy Pro). Hevy-Freigabelinks (hevy.com/routine/…)
 * laden ihre Inhalte über eine geschützte interne Schnittstelle und werden deshalb nicht
 * direkt gelesen.
 *
 * Eine Hevy-Routine entspricht einem Trainingstag; ein Ordner einem Plan.
 */
import { z } from "zod";
import { cleanText, emptyExercise, IMPORT_LIMITS, type ImportedDay, type ImportedPlan } from "./types";

const setSchema = z.object({
  index: z.number().optional(),
  type: z.string().nullish(),
  weight_kg: z.number().nullish(),
  reps: z.number().nullish(),
  rep_range: z.object({ start: z.number().nullish(), end: z.number().nullish() }).nullish(),
  duration_seconds: z.number().nullish(),
  rpe: z.number().nullish(),
});
const exerciseSchema = z.object({
  index: z.number().optional(),
  title: z.string(),
  rest_seconds: z.number().nullish(),
  notes: z.string().nullish(),
  exercise_template_id: z.string().nullish(),
  superset_id: z.number().nullish(),
  sets: z.array(setSchema).max(30),
});
export const hevyRoutineSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  folder_id: z.number().nullish(),
  exercises: z.array(exerciseSchema).max(50),
});
export type HevyRoutine = z.infer<typeof hevyRoutineSchema>;
export const hevyFolderSchema = z.object({ id: z.number(), index: z.number().optional(), title: z.string() });
export type HevyFolder = z.infer<typeof hevyFolderSchema>;

function intOrNull(n: number | null | undefined) {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

export function hevyRoutineToDay(r: HevyRoutine): ImportedDay {
  const exercises = [...r.exercises]
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .slice(0, IMPORT_LIMITS.maxExercisesPerDay + 5)
    .map((x) => {
      const e = emptyExercise(cleanText(x.title, IMPORT_LIMITS.maxNameChars));
      const sets = [...x.sets].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
      const working = sets.filter((s) => s.type !== "warmup");
      e.warmupSets = sets.length ? sets.length - working.length : null;
      e.sets = working.length || null;
      e.dropSets = working.filter((s) => s.type === "dropset").length;
      e.failureSets = working.filter((s) => s.type === "failure").length;
      const lows: number[] = [];
      const highs: number[] = [];
      for (const s of working) {
        const lo = intOrNull(s.rep_range?.start ?? s.reps);
        const hi = intOrNull(s.rep_range?.end ?? s.rep_range?.start ?? s.reps);
        if (lo !== null) lows.push(lo);
        if (hi !== null) highs.push(hi);
      }
      e.repMin = lows.length ? Math.min(...lows) : null;
      e.repMax = highs.length ? Math.max(...highs) : null;
      const durations = working.map((s) => intOrNull(s.duration_seconds)).filter((v): v is number => v !== null);
      e.durationSeconds = durations.length ? Math.max(...durations) : null;
      const weights = working.map((s) => s.weight_kg).filter((v): v is number => typeof v === "number" && v > 0);
      e.weightKg = weights.length ? Math.max(...weights) : null;
      const rpes = working.map((s) => s.rpe).filter((v): v is number => typeof v === "number" && v >= 1 && v <= 10);
      e.rpe = rpes.length ? Math.max(...rpes) : null;
      e.restSeconds = typeof x.rest_seconds === "number" && x.rest_seconds >= 0 ? Math.round(x.rest_seconds) : null;
      e.notes = x.notes ? cleanText(x.notes, IMPORT_LIMITS.maxNoteChars) || null : null;
      e.supersetKey = typeof x.superset_id === "number" ? `h${x.superset_id}` : null;
      return e;
    });
  return { name: cleanText(r.title, 40) || null, weekday: null, exercises };
}

export function hevyRoutinesToPlan(name: string | null, routines: HevyRoutine[], source: "hevy_api" = "hevy_api"): ImportedPlan {
  return {
    source,
    name: name ? cleanText(name, 80) : routines.length === 1 ? cleanText(routines[0].title, 80) : null,
    days: routines.slice(0, IMPORT_LIMITS.maxDays + 3).map(hevyRoutineToDay).filter((d) => d.exercises.length > 0),
    notes: [],
    unavailable: ["Wochentage", "RIR (Hevy speichert in Routinen nur optional RPE)"],
  };
}
