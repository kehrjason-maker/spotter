import { formatDecimalDe } from "../../dates";

/**
 * Einheitliche Definition eines erledigten Arbeitssatzes für Trainingsmodus, Auswertung,
 * Zusammenfassung und Verlauf: kein Aufwärmsatz, abgehakt und mit Wiederholungen
 * oder (bei Halteübungen) mit einer Dauer.
 */
export interface DoneCheckSet {
  type: string;
  reps: number | null;
  durationSeconds?: number | null;
  completedAt: string | null;
}

export function isDoneWorkingSet(s: DoneCheckSet): boolean {
  return s.type !== "warmup" && s.completedAt !== null && ((s.reps ?? 0) > 0 || (s.durationSeconds ?? 0) > 0);
}

export type LoadMode = "load" | "assisted" | "time";

/**
 * Kurzdarstellung eines Satzes, je nach Erfassungsart:
 * Last „80×8“, Körpergewicht „8 Wdh.“, Unterstützung „−20 kg×8“, Halteübung „45 s“ bzw. „10 kg · 45 s“.
 */
export function describeSet(s: { weightKg: number | null; reps: number | null; durationSeconds?: number | null }, mode: LoadMode): string {
  if (mode === "time") {
    const dur = s.durationSeconds ? `${s.durationSeconds} s` : "–";
    return s.weightKg ? `${formatDecimalDe(s.weightKg)} kg · ${dur}` : dur;
  }
  const reps = s.reps ?? 0;
  if (mode === "assisted") return s.weightKg ? `−${formatDecimalDe(s.weightKg)} kg×${reps}` : `${reps} Wdh.`;
  return s.weightKg ? `${formatDecimalDe(s.weightKg)}×${reps}` : `${reps} Wdh.`;
}
