/**
 * Kompakte Kennzahlen eines Trainingstags bzw. Plans für Übersichten
 * (Trainingsseite, gespeicherte Pläne, Vorschau). Dauer mit demselben Zeitmodell wie der Generator.
 */
import type { Exercise } from "../exercises/types";
import { estimateDayMinutes, estimateExerciseMinutes } from "./generator";

export interface DayExerciseRef {
  exercise_id: string;
  sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
  rest_seconds: number;
  warmup_sets: number;
}

export interface DaySummary {
  exercises: number;
  /** Geplante Arbeitssätze (ohne Aufwärmsätze). */
  workingSets: number;
  /** Geschätzte Dauer in Minuten, auf 5 gerundet; 0 ohne Übungen. */
  minutes: number;
}

/** Ohne Katalogeintrag (z. B. gelöschte eigene Übung): durchschnittliche Rüstzeit. */
const FALLBACK: Pick<Exercise, "setupMinutes" | "unilateral"> = { setupMinutes: 1, unilateral: false };

export function daySummary(list: DayExerciseRef[], lookup: (id: string) => Pick<Exercise, "setupMinutes" | "unilateral"> | undefined): DaySummary {
  const minutes = estimateDayMinutes(
    list.map((e) => ({
      estimatedMinutes: estimateExerciseMinutes((lookup(e.exercise_id) ?? FALLBACK) as Exercise, {
        sets: e.sets,
        repMin: e.rep_min,
        repMax: e.rep_max,
        targetRir: e.target_rir ?? 2,
        restSeconds: e.rest_seconds,
        warmupSets: e.warmup_sets,
      }),
    })),
  );
  return {
    exercises: list.length,
    workingSets: list.reduce((n, e) => n + e.sets, 0),
    minutes: minutes ? Math.max(5, Math.round(minutes / 5) * 5) : 0,
  };
}

/** „6 Übungen · 18 Sätze · ca. 55 min“ */
export function daySummaryText(s: DaySummary): string {
  const parts = [`${s.exercises} ${s.exercises === 1 ? "Übung" : "Übungen"}`, `${s.workingSets} ${s.workingSets === 1 ? "Satz" : "Sätze"}`];
  if (s.minutes) parts.push(`ca. ${s.minutes} min`);
  return parts.join(" · ");
}

/** Spanne der Einheitsdauer eines Plans, z. B. „50–65 min“. */
export function planMinutesText(days: DaySummary[]): string | null {
  const m = days.map((d) => d.minutes).filter((x) => x > 0);
  if (!m.length) return null;
  const lo = Math.min(...m);
  const hi = Math.max(...m);
  return lo === hi ? `ca. ${lo} min` : `${lo}–${hi} min`;
}
