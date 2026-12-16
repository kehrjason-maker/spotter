/**
 * Trainingsverlauf als CSV (eine Zeile je erledigtem Satz). Semikolon, Dezimalkomma, UTF-8 mit BOM:
 * öffnet so in deutschem Excel und Numbers korrekt. Nur echte Werte; fehlende bleiben leer (nie 0).
 */
import { csvCell } from "@/lib/domain/feedback/csv";
import { SET_TYPE_INFO, type SetType } from "./sets";

export interface WorkoutCsvRow {
  /** Lokales Datum und Uhrzeit des Trainingsbeginns (Zeitzone des Profils). */
  date: string;
  time: string;
  workout: string;
  status: string | null;
  deload: boolean;
  exercise: string;
  /** Laufende Nummer des Satzes innerhalb der Übung (alle Satztypen). */
  setNo: number;
  setType: string;
  weightKg: number | null;
  reps: number | null;
  durationSeconds: number | null;
  rir: number | null;
}

const HEADER = ["Datum", "Uhrzeit", "Training", "Status", "Entlastungswoche", "Übung", "Satz", "Satztyp", "Gewicht (kg)", "Wiederholungen", "Dauer (s)", "RIR"];

const STATUS_DE: Record<string, string> = { completed: "Vollständig", partial: "Teilweise", aborted: "Abgebrochen" };

const num = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

export function workoutsCsv(rows: WorkoutCsvRow[]): string {
  const lines = rows.map((r) =>
    [
      r.date,
      r.time,
      csvCell(r.workout),
      r.status ? (STATUS_DE[r.status] ?? r.status) : "",
      r.deload ? "ja" : "nein",
      csvCell(r.exercise),
      String(r.setNo),
      SET_TYPE_INFO[r.setType as SetType]?.name ?? csvCell(r.setType),
      num(r.weightKg),
      num(r.reps),
      num(r.durationSeconds),
      num(r.rir),
    ].join(";"),
  );
  return "\uFEFF" + [HEADER.join(";"), ...lines].join("\r\n") + "\r\n";
}
