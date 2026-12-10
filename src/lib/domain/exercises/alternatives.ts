import { ALL_EXERCISES, getExercise } from "./catalog";
import { canonicalExerciseId } from "./duplicates";
import { JOINT_LABELS_DE, type Equipment, type Exercise, type Joint } from "./types";

/** Trainingsangaben des Nutzers, die bei der Auswahl von Alternativen berücksichtigt werden. */
export interface TrainingContext {
  equipment: Equipment[];
  /** Fitnessstudio: Ausstattung angenommen statt einzeln angegeben (siehe training/equipment.ts). */
  equipmentAssumed?: boolean;
  limitations: Joint[];
  excludedExerciseIds: string[];
}

export interface Alternative {
  exercise: Exercise;
  /** Warum die Übung passt (z. B. „gleiches Bewegungsmuster"). */
  reasons: string[];
  /** Hinweis, wenn eine angegebene Einschränkung betroffen ist. */
  caution: string | null;
}

/**
 * Alternativen zu einer Übung: gleiche Zielmuskeln bzw. gleiches Bewegungsmuster,
 * nur mit vorhandener Ausstattung und ohne ausgeschlossene Übungen. Übungen, die eine
 * eingeschränkte Körperregion belasten, stehen hinten und tragen einen Hinweis.
 * Ohne bekannten Kontext (z. B. offline ohne Daten) wird nicht nach Ausstattung gefiltert.
 */
export function rankAlternatives(id: string, ctx: TrainingContext | null, limit = 8): Alternative[] {
  const ex = getExercise(id);
  if (!ex) return [];
  const eq = ctx ? new Set<Equipment>([...ctx.equipment, "bodyweight"]) : null;
  const excluded = new Set(ctx?.excludedExerciseIds ?? []);
  const limits = new Set(ctx?.limitations ?? []);
  const primary = new Set(ex.primary);

  const scored: { alt: Alternative; score: number }[] = [];
  for (const e of ALL_EXERCISES) {
    // Die zusammengeführte Hauptübung ist dieselbe Übung, keine Alternative.
    if (e.id === id || e.id === canonicalExerciseId(id) || e.category !== ex.category || excluded.has(e.id)) continue;
    if (eq && !e.equipment.every((x) => eq.has(x))) continue;
    const listed = ex.alternatives.includes(e.id);
    const samePattern = e.pattern === ex.pattern;
    const sharedMuscles = e.primary.filter((m) => primary.has(m)).length;
    if (!listed && !samePattern && !sharedMuscles) continue;
    const reasons: string[] = [];
    if (sharedMuscles) reasons.push("gleiche Zielmuskeln");
    if (samePattern) reasons.push("gleiches Bewegungsmuster");
    const conflict = e.jointStress.find((j) => limits.has(j));
    const score = (listed ? 3 : 0) + (samePattern ? 2 : 0) + Math.min(2, sharedMuscles) * 1.5 + (e.mechanics === ex.mechanics ? 1 : 0) + (e.source ? 0 : 1) - (conflict ? 10 : 0);
    scored.push({ alt: { exercise: e, reasons, caution: conflict ? `Belastet ${JOINT_LABELS_DE[conflict]} (Einschränkung angegeben)` : null }, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.alt.exercise.nameDe.localeCompare(b.alt.exercise.nameDe, "de"))
    .slice(0, limit)
    .map((s) => s.alt);
}
