/**
 * Entlastungswoche (Deload): eine Woche mit etwa halbem Volumen und mehr Reserve, gleiche Übungen und
 * gleiches Gewicht. Wird nur vom Nutzer gestartet (Empfehlung kommt aus der Leistungsbewertung,
 * `assessFatigue`), nie automatisch nach Kalender.
 *
 * Regeln (Produktentscheidung, siehe docs/knowledge/training.md):
 * - Sätze je Übung halbiert, aufgerundet, mindestens 1.
 * - Ziel-RIR +2 (höchstens 4), d. h. zwei Wiederholungen mehr in Reserve.
 * - Gewicht wie im letzten Training; Wiederholungen je Satz 2 weniger als zuletzt (mindestens 1).
 * - Trainings dieser Woche zählen für Verlauf und Rekorde, aber nicht für Progression und Ermüdungsbewertung.
 */
import { addDays } from "@/lib/dates";
import { isNumberedSet } from "@/lib/domain/workout/sets";
import type { ExercisePlan, PreviousSet, Recommendation, WorkoutTemplate } from "@/lib/domain/workout/session";

export const DELOAD_DAYS = 7;
export const DELOAD_EXTRA_RIR = 2;
export const DELOAD_MAX_RIR = 4;
export const DELOAD_REP_REDUCTION = 2;

export interface DeloadWeek {
  startsOn: string;
  endsOn: string;
}

/** Entlastungswoche, die am Datum (YYYY-MM-DD) gilt. */
export function activeDeload<T extends DeloadWeek>(weeks: readonly T[], date: string): T | null {
  return weeks.find((w) => w.startsOn <= date && date <= w.endsOn) ?? null;
}

/** Neue Entlastungswoche ab `today`: sieben Kalendertage einschließlich heute. */
export function newDeloadWeek(today: string): DeloadWeek {
  return { startsOn: today, endsOn: addDays(today, DELOAD_DAYS - 1) };
}

/**
 * Vorzeitig beenden: Die Woche endet gestern, Trainings von heute laufen wieder normal.
 * `null`, wenn sie erst heute begonnen hat (dann wird sie ganz entfernt).
 */
export function endDeloadEarly(week: DeloadWeek, today: string): DeloadWeek | null {
  const yesterday = addDays(today, -1);
  return week.startsOn > yesterday ? null : { startsOn: week.startsOn, endsOn: yesterday };
}

/** Arbeitssätze in der Entlastungswoche: halbiert, aufgerundet, mindestens 1. */
export function deloadSets(sets: number): number {
  return Math.max(1, Math.ceil(sets / 2));
}

export function deloadPlan(plan: ExercisePlan): ExercisePlan {
  return {
    ...plan,
    sets: deloadSets(plan.sets),
    targetRir: Math.min(DELOAD_MAX_RIR, (plan.targetRir ?? 2) + DELOAD_EXTRA_RIR),
  };
}

/** Vorbelegung für die Entlastung aus der letzten Leistung; ohne Gewicht keine Vorgabe (nie erfunden). */
export function deloadRecommendation(previous: readonly PreviousSet[], sets: number): Recommendation | null {
  const numbered = previous.filter((p) => (!p.type || isNumberedSet(p.type)) && p.reps > 0);
  if (!numbered.length) return null;
  const targets = Array.from({ length: sets }, (_, i) => {
    const p = numbered[i] ?? numbered.at(-1)!;
    return { weightKg: p.weightKg, reps: Math.max(1, p.reps - DELOAD_REP_REDUCTION) };
  });
  if (targets.every((t) => t.weightKg === null)) return null;
  return {
    id: "deload",
    kind: "deload",
    reason: `Entlastungswoche: gleiches Gewicht wie zuletzt, halbe Satzzahl und ${DELOAD_EXTRA_RIR} Wiederholungen mehr in Reserve. Deine Steigerung geht danach weiter, diese Woche zählt nicht für die Progression.`,
    targets,
  };
}

/** Vorlage eines Plantags für die Entlastungswoche (offene Steigerungsempfehlungen ruhen solange). */
export function deloadTemplate(t: WorkoutTemplate): WorkoutTemplate {
  return {
    ...t,
    exercises: t.exercises.map((e) => {
      if (!e.plan) return e;
      const plan = deloadPlan(e.plan);
      return { ...e, plan, recommendation: deloadRecommendation(e.previous, plan.sets) };
    }),
  };
}
