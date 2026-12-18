/**
 * Vergleichswerte direkt am Satz im Trainingsmodus: was beim letzten Mal in diesem Satz geschafft wurde
 * und – nur wenn die Progressions-Engine konkrete Werte abgeleitet hat – das Ziel für heute.
 * Ohne Vergleichsdaten wird nichts erfunden: Dann gibt es weder „Letztes Mal“ noch ein Ziel.
 */
import { formatDecimalDe } from "../../dates";
import type { PreviousSet, WorkoutExercise } from "./session";
import { isNumberedSet, type LoadMode } from "./sets";

export interface SetComparison {
  /** z. B. „80 kg × 8“; null ohne frühere Leistung für diesen Satz. */
  last: string | null;
  /** z. B. „82,5 kg × 8“; null ohne konkrete Empfehlung (erste Einheit, Zeitübungen, Zusatzübung). */
  target: string | null;
}

function weightText(kg: number | null, mode: LoadMode): string | null {
  if (kg === null || kg <= 0) return mode === "assisted" ? "ohne Hilfe" : null;
  return `${formatDecimalDe(kg)} kg${mode === "assisted" ? " Hilfe" : ""}`;
}

function format(weightKg: number | null, reps: number, mode: LoadMode): string {
  const w = weightText(weightKg, mode);
  return w ? `${w} × ${reps}` : `${reps} Wdh.`;
}

function formatPrevious(p: PreviousSet, mode: LoadMode): string | null {
  if (mode === "time") {
    if (!p.durationSeconds) return null;
    const w = weightText(p.weightKg, mode);
    return w ? `${p.durationSeconds} s · ${w}` : `${p.durationSeconds} s`;
  }
  if (!p.reps) return null;
  return format(p.weightKg, p.reps, mode);
}

/**
 * @param workingIndex 0-basierte Nummer des Satzes unter den gezählten Sätzen (Arbeitssätze, Top-/Back-off-Sätze),
 *   so wie der Trainingsmodus sie als S1, S2 … zeigt.
 */
export function setComparison(ex: Pick<WorkoutExercise, "previous" | "recommendation">, workingIndex: number, mode: LoadMode): SetComparison {
  const numbered = ex.previous.filter((p) => !p.type || isNumberedSet(p.type));
  const prev = numbered[workingIndex] ?? null;
  const rec = ex.recommendation;
  const t = rec && rec.kind !== "first_session" && mode !== "time" ? (rec.targets[workingIndex] ?? null) : null;
  return {
    last: prev ? formatPrevious(prev, mode) : null,
    target: t && t.reps > 0 ? format(t.weightKg, t.reps, mode) : null,
  };
}
