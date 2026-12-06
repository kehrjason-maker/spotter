/**
 * Zentrale Workout-Statuslogik.
 *
 * Dashboard, Kalender, Historie, Statistiken und Wochenbericht MÜSSEN diese
 * Funktionen verwenden, damit Status überall identisch bewertet wird.
 */

export const WORKOUT_STATUSES = ["planned", "in_progress", "partial", "completed", "skipped", "aborted"] as const;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];

export const WORKOUT_STATUS_LABELS_DE: Record<WorkoutStatus, string> = {
  planned: "Geplant",
  in_progress: "Gestartet",
  partial: "Teilweise absolviert",
  completed: "Vollständig absolviert",
  skipped: "Übersprungen",
  aborted: "Abgebrochen",
};

/** Anteil der geplanten Arbeitssätze, ab dem ein geplantes Workout als vollständig gilt. */
export const COMPLETION_THRESHOLD = 0.9;

export interface WorkoutStatusInput {
  isSpontaneous: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  /** Nutzer hat die geplante Einheit bewusst übersprungen. */
  skipped?: boolean;
  /** Nutzer hat das Training aktiv abgebrochen. */
  abortedByUser?: boolean;
  /** Geplante Arbeitssätze je geplanter Übung. */
  planned: { plannedExerciseId: string; sets: number }[];
  /** Abgeschlossene Arbeitssätze je Übung (geplante oder ersetzende Übung). */
  performed: { plannedExerciseId: string | null; completedSets: number }[];
}

export interface WorkoutStatusResult {
  status: WorkoutStatus;
  /** 0–1, Anteil der geplanten Arbeitssätze (bei spontanen Workouts 1, sofern Sätze vorhanden). */
  completionRatio: number;
  completedSets: number;
  plannedSets: number;
  /** Zählt als vollständig absolviertes Training (für Adhärenz). */
  countsAsCompleted: boolean;
  /** Es wurde tatsächlich trainiert (mind. ein Satz). Zählt für Volumenstatistiken. */
  countsAsTrained: boolean;
  label: string;
}

export function deriveWorkoutStatus(input: WorkoutStatusInput): WorkoutStatusResult {
  const plannedSets = input.planned.reduce((s, p) => s + Math.max(0, p.sets), 0);
  const completedSets = input.performed.reduce((s, p) => s + Math.max(0, p.completedSets), 0);

  // Satzerfüllung je geplanter Übung, gedeckelt auf die geplante Anzahl,
  // damit Zusatzsätze einer Übung fehlende Übungen nicht „ausgleichen“.
  let credited = 0;
  for (const p of input.planned) {
    const done = input.performed
      .filter((x) => x.plannedExerciseId === p.plannedExerciseId)
      .reduce((s, x) => s + x.completedSets, 0);
    credited += Math.min(done, p.sets);
  }
  const ratio = input.isSpontaneous ? (completedSets > 0 ? 1 : 0) : plannedSets > 0 ? credited / plannedSets : 0;

  let status: WorkoutStatus;
  if (input.skipped && !input.startedAt) status = "skipped";
  else if (!input.startedAt) status = "planned";
  else if (!input.finishedAt) status = "in_progress";
  else if (completedSets === 0 || input.abortedByUser) status = "aborted";
  else if (input.isSpontaneous) status = "completed";
  else status = ratio >= COMPLETION_THRESHOLD ? "completed" : "partial";

  const label =
    status === "completed" && input.isSpontaneous ? "Spontan absolviert" : WORKOUT_STATUS_LABELS_DE[status];

  return {
    status,
    completionRatio: Math.round(ratio * 100) / 100,
    completedSets,
    plannedSets,
    countsAsCompleted: status === "completed",
    countsAsTrained: completedSets > 0 && status !== "in_progress" ? true : completedSets > 0,
    label,
  };
}

export interface WeekSummaryInput {
  isSpontaneous: boolean;
  result: WorkoutStatusResult;
}

export interface WeekSummary {
  plannedSessions: number;
  completedPlanned: number;
  partialPlanned: number;
  skipped: number;
  aborted: number;
  spontaneous: number;
  /** Abgeschlossene geplante Einheiten / geplante Einheiten (ohne laufende). */
  adherence: number | null;
  trainedSessions: number;
}

/** Einheitliche Wochenzusammenfassung für Dashboard, Kalender und Report. */
export function summarizeWeek(sessions: WeekSummaryInput[], plannedSessionsInWeek: number): WeekSummary {
  const planned = sessions.filter((s) => !s.isSpontaneous);
  const completedPlanned = planned.filter((s) => s.result.status === "completed").length;
  const partialPlanned = planned.filter((s) => s.result.status === "partial").length;
  return {
    plannedSessions: plannedSessionsInWeek,
    completedPlanned,
    partialPlanned,
    skipped: planned.filter((s) => s.result.status === "skipped").length,
    aborted: sessions.filter((s) => s.result.status === "aborted").length,
    spontaneous: sessions.filter((s) => s.isSpontaneous && s.result.status === "completed").length,
    adherence: plannedSessionsInWeek > 0 ? Math.round((completedPlanned / plannedSessionsInWeek) * 100) / 100 : null,
    trainedSessions: sessions.filter((s) => s.result.countsAsTrained && s.result.status !== "in_progress").length,
  };
}
