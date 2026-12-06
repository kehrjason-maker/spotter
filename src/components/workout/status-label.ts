import { WORKOUT_STATUS_LABELS_DE, type WorkoutStatus } from "@/lib/domain/workout/status";

/** Anzeige-Label eines gespeicherten Workouts (Status kommt aus der zentralen Statuslogik). */
export function statusLabel(s: { status: WorkoutStatus; is_spontaneous: boolean; finalized_at: string | null }): string {
  if (!s.finalized_at && s.status === "in_progress") return "Läuft / wird übertragen";
  if (s.status === "completed" && s.is_spontaneous) return "Spontan absolviert";
  return WORKOUT_STATUS_LABELS_DE[s.status];
}

export function statusTone(status: string): string {
  if (status === "completed") return "bg-primary-soft text-primary";
  if (status === "partial") return "bg-warning-soft text-warning";
  if (status === "aborted" || status === "skipped") return "bg-danger-soft text-danger";
  return "bg-surface-2 text-muted";
}

