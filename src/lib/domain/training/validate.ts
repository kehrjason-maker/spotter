import { getExercise } from "../exercises/catalog";
import { JOINT_LABELS_DE } from "../exercises/types";
import { MUSCLE_LABELS_DE, PLANNED_MUSCLES } from "../muscles";
import { missingEquipment, missingEquipmentMessage } from "./equipment";
import type { GeneratedPlan, PlanIssue, TrainingProfile } from "./types";

/** Toleranz für das Zeitbudget (Schätzungen sind nie exakt). */
const BUDGET_TOLERANCE_MIN = 3;

/**
 * Fachliche und technische Validierung eines Trainingsplans.
 * Pläne mit Fehlern (severity "error") dürfen dem Nutzer nicht als fertig angezeigt werden.
 */
export function validatePlan(plan: Pick<GeneratedPlan, "days" | "volume">, profile: TrainingProfile): PlanIssue[] {
  const issues: PlanIssue[] = [];
  const excluded = new Set(profile.excludedExerciseIds ?? []);
  const limits = new Set(profile.limitations ?? []);

  if (plan.days.length === 0) issues.push({ severity: "error", code: "no_days", message: "Der Plan enthält keine Trainingstage." });

  for (const [dayIndex, day] of plan.days.entries()) {
    if (day.exercises.length === 0)
      issues.push({ severity: "error", dayIndex, code: "empty_day", message: `${day.name} enthält keine Übungen.` });
    const seen = new Set<string>();
    for (const pe of day.exercises) {
      const ex = getExercise(pe.exerciseId);
      if (!ex) {
        issues.push({ severity: "error", dayIndex, code: "unknown_exercise", message: `Unbekannte Übung ${pe.exerciseId}.` });
        continue;
      }
      if (seen.has(ex.id))
        issues.push({ severity: "error", dayIndex, code: "duplicate_exercise", message: `${ex.nameDe} kommt in ${day.name} doppelt vor.` });
      seen.add(ex.id);
      if (excluded.has(ex.id))
        issues.push({ severity: "error", dayIndex, code: "excluded_exercise", message: `${ex.nameDe} wurde ausgeschlossen, ist aber im Plan.` });
      const missing = missingEquipment(ex.equipment, profile.equipment);
      if (missing.length) issues.push({ severity: "error", dayIndex, code: "missing_equipment", message: missingEquipmentMessage(ex.nameDe, missing) });
      const conflict = ex.jointStress.find((j) => limits.has(j));
      if (conflict)
        issues.push({
          severity: "error",
          dayIndex,
          code: "limitation_conflict",
          message: `${ex.nameDe} belastet ${JOINT_LABELS_DE[conflict]}, wofür eine Einschränkung angegeben ist.`,
        });
      if (pe.sets < 1 || pe.sets > 6)
        issues.push({ severity: "error", dayIndex, code: "invalid_sets", message: `${ex.nameDe}: unplausible Satzanzahl ${pe.sets}.` });
      if (pe.repMin < 1 || pe.repMax < pe.repMin || pe.repMax > 30)
        issues.push({ severity: "error", dayIndex, code: "invalid_reps", message: `${ex.nameDe}: ungültiger Wiederholungsbereich.` });
      if (pe.targetRir < 0 || pe.targetRir > 5)
        issues.push({ severity: "error", dayIndex, code: "invalid_rir", message: `${ex.nameDe}: ungültiges Ziel-RIR.` });
    }
    if (day.estimatedMinutes > profile.sessionMinutes + BUDGET_TOLERANCE_MIN)
      issues.push({
        severity: "error",
        dayIndex,
        code: "over_time_budget",
        message: `${day.name} dauert geschätzt ${day.estimatedMinutes} Minuten (Budget ${profile.sessionMinutes}).`,
      });
  }

  const totalSets = plan.volume.reduce((s, v) => s + v.directSets, 0);
  if (totalSets > 0) {
    for (const v of plan.volume) {
      if (!PLANNED_MUSCLES.includes(v.muscle)) continue;
      if (v.effectiveSets === 0)
        issues.push({
          severity: "warning",
          code: "muscle_untrained",
          message: `${MUSCLE_LABELS_DE[v.muscle]} wird in diesem Plan nicht trainiert.`,
        });
    }
  }
  // Dieselbe Übung an mehreren Tagen ergibt denselben Hinweis nur einmal.
  const seenIssues = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.severity}|${i.code}|${i.message}`;
    if (seenIssues.has(key)) return false;
    seenIssues.add(key);
    return true;
  });
}

export function hasBlockingIssues(issues: PlanIssue[]): boolean {
  return issues.some((i) => i.severity === "error");
}
