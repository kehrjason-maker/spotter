import type { ManualDay, ManualExercise } from "./manual";

/** Felder, die im Planeditor für mehrere Übungen gleichzeitig geändert werden können. */
export interface BulkPatch {
  sets?: number;
  repMin?: number;
  repMax?: number;
  targetRir?: number;
  restSeconds?: number;
}

/** Übernimmt nur die ausgefüllten Felder; leere bleiben, wie sie sind. Der Bereich bleibt gültig (bis ≥ von). */
export function applyBulk<T extends ManualExercise>(e: T, p: BulkPatch): T {
  const repMin = p.repMin ?? e.repMin;
  const repMax = Math.max(repMin, p.repMax ?? e.repMax);
  return {
    ...e,
    sets: p.sets ?? e.sets,
    targetRir: p.targetRir ?? e.targetRir,
    restSeconds: p.restSeconds ?? e.restSeconds,
    repMin,
    repMax,
  };
}

/**
 * Kopie eines Trainingstags: ohne festen Wochentag und ohne Fortführung des alten Tags (die Kopie ist
 * ein neuer Tag, Verlauf und Empfehlungen bleiben beim Original). Supersätze bleiben innerhalb der
 * Kopie verbunden, bekommen aber eigene Kennungen, damit sie nicht mit dem Original verschmelzen.
 */
export function copyDay<D extends ManualDay>(day: D, newId: () => string, fallbackName: string): D {
  const groups = new Map<string, string>();
  const groupOf = (g: string) => {
    if (!groups.has(g)) groups.set(g, newId());
    return groups.get(g) as string;
  };
  return {
    ...day,
    continuesDayId: null,
    name: `${day.name || fallbackName} (Kopie)`.slice(0, 40),
    weekday: null,
    exercises: day.exercises.map((e) => ({ ...e, supersetGroup: e.supersetGroup ? groupOf(e.supersetGroup) : e.supersetGroup })),
  };
}
