import { getExercise } from "../exercises/catalog";
import { MUSCLE_SIZE, MUSCLES, PLANNED_MUSCLES, type Muscle } from "../muscles";
import type { Experience, MuscleVolume, PlannedDay, TrainingStyle } from "./types";

/** Gewichtung indirekter Sätze im Volumenmodell (fraktionale Zählung). */
export const INDIRECT_WEIGHT = 0.5;

/** Basis-Wochenvolumen (effektive Sätze) für eine mittelgroße/große Muskelgruppe. */
const BASE_WEEKLY_SETS: Record<Experience, number> = {
  beginner: 8,
  intermediate: 11,
  advanced: 13,
};

/** Obergrenze für priorisierte Muskeln pro Woche. */
const PRIORITY_CAP: Record<Experience, number> = {
  beginner: 14,
  intermediate: 19,
  advanced: 22,
};

/** Mindestvolumen zur Erhaltung nicht priorisierter Muskelgruppen. */
export const MAINTENANCE_FLOOR = 4;

const SIZE_FACTOR = { large: 1, medium: 0.9, small: 0.6 } as const;

export interface VolumeTargetInput {
  experience: Experience;
  style: TrainingStyle;
  priorityMuscles: Set<Muscle>;
}

/**
 * Wöchentliche Zielvolumina in effektiven Sätzen.
 *
 * - Priorisierte Muskeln: ca. +50 % gegenüber Basis (mind. +4 Sätze), gedeckelt.
 * - Nicht priorisierte Muskeln: leicht reduziert, wenn Prioritäten bestehen
 *   (Ermüdungsbudget), nie unter das Erhaltungsminimum.
 */
export function weeklyVolumeTargets(input: VolumeTargetInput): Record<Muscle, number> {
  const base = BASE_WEEKLY_SETS[input.experience];
  const styleFactor = input.style === "strength" ? 0.85 : input.style === "general" ? 0.8 : 1;
  const hasPriorities = input.priorityMuscles.size > 0;
  const out = {} as Record<Muscle, number>;

  for (const m of MUSCLES) {
    if (!PLANNED_MUSCLES.includes(m)) {
      out[m] = 0;
      continue;
    }
    const sizeBase = base * SIZE_FACTOR[MUSCLE_SIZE[m]] * styleFactor;
    if (input.priorityMuscles.has(m)) {
      const boosted = Math.max(sizeBase * 1.5, sizeBase + 4);
      out[m] = Math.round(Math.min(boosted, PRIORITY_CAP[input.experience]));
    } else {
      const reduced = hasPriorities ? sizeBase * 0.9 : sizeBase;
      out[m] = Math.round(Math.max(reduced, MAINTENANCE_FLOOR * SIZE_FACTOR[MUSCLE_SIZE[m]]));
    }
  }
  return out;
}

/** Faktor für die Obergrenze nicht priorisierter Muskeln gegenüber dem Basisvolumen. */
const UPPER_FACTOR = 1.35;

/**
 * Obergrenze je Muskel, bis zu der freie Trainingszeit mit zusätzlichen Sätzen gefüllt wird.
 * Hintergrund: Die Dosis-Wirkung flacht mit steigendem Volumen ab (siehe docs/knowledge/training.md).
 * Wer mehr Zeit angibt (z. B. 6 × 60 Minuten), soll sinnvolle Einheiten bekommen statt 30-Minuten-Tage,
 * aber nicht unbegrenzt mehr Sätze. Priorisierte Muskeln: bestehende Prioritätsgrenze.
 * Produktentscheidung (Engine 1.3.0): +35 % über dem Basisvolumen.
 */
export function upperWeeklySets(input: VolumeTargetInput): Record<Muscle, number> {
  const targets = weeklyVolumeTargets(input);
  const base = BASE_WEEKLY_SETS[input.experience];
  const styleFactor = input.style === "strength" ? 0.85 : input.style === "general" ? 0.8 : 1;
  const out = {} as Record<Muscle, number>;
  for (const m of MUSCLES) {
    if (!PLANNED_MUSCLES.includes(m)) {
      out[m] = 0;
      continue;
    }
    out[m] = input.priorityMuscles.has(m)
      ? PRIORITY_CAP[input.experience]
      : Math.max(targets[m], Math.round(base * SIZE_FACTOR[MUSCLE_SIZE[m]] * styleFactor * UPPER_FACTOR));
  }
  return out;
}

/** Berechnet das tatsächliche Volumen eines Plans pro Muskelgruppe. */
export function computeVolume(days: PlannedDay[], targets?: Partial<Record<Muscle, number>>): MuscleVolume[] {
  const direct = new Map<Muscle, number>();
  const indirect = new Map<Muscle, number>();
  const perDayEffective = new Map<Muscle, number[]>();

  days.forEach((day, dayIdx) => {
    for (const pe of day.exercises) {
      const ex = getExercise(pe.exerciseId);
      if (!ex) continue;
      for (const m of ex.primary) {
        direct.set(m, (direct.get(m) ?? 0) + pe.sets);
        addDay(perDayEffective, m, dayIdx, days.length, pe.sets);
      }
      for (const m of ex.secondary) {
        indirect.set(m, (indirect.get(m) ?? 0) + pe.sets);
        addDay(perDayEffective, m, dayIdx, days.length, pe.sets * INDIRECT_WEIGHT);
      }
    }
  });

  return MUSCLES.map((m) => {
    const d = direct.get(m) ?? 0;
    const i = indirect.get(m) ?? 0;
    const freq = (perDayEffective.get(m) ?? []).filter((v) => v >= 2).length;
    return {
      muscle: m,
      directSets: d,
      indirectSets: i,
      effectiveSets: round1(d + i * INDIRECT_WEIGHT),
      frequency: freq,
      targetSets: targets?.[m] ?? 0,
    };
  });
}

function addDay(map: Map<Muscle, number[]>, m: Muscle, idx: number, len: number, v: number) {
  let arr = map.get(m);
  if (!arr) {
    arr = new Array(len).fill(0);
    map.set(m, arr);
  }
  arr[idx] += v;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}
