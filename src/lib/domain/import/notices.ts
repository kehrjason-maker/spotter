import type { PlanIssue } from "../training/types";

export interface ImportNotices {
  /** Blockieren das Speichern (z. B. doppelte Übung an einem Tag). */
  errors: string[];
  /** Gesundheitliche Einschränkungen und ausgeschlossene Übungen: immer sichtbar, blockieren nicht. */
  health: string[];
  /** Laut Angaben fehlende Geräte (nur Homegym; im Fitnessstudio ist die Ausstattung angenommen). */
  equipment: string[];
  /** Übrige Hinweise (Zeitbudget, untrainierte Muskeln): eingeklappt. */
  other: string[];
}

const HEALTH = new Set(["limitation_conflict", "excluded_exercise"]);

/**
 * Ordnet die Prüfergebnisse eines Imports für die Vorschau: Fehler, Gesundheit, Ausstattung, Sonstiges.
 * Gleiche Meldungen erscheinen nur einmal. Importierte Pläne bleiben originalgetreu: Nur echte Fehler blockieren.
 */
export function importNotices(issues: readonly PlanIssue[]): ImportNotices {
  const out: ImportNotices = { errors: [], health: [], equipment: [], other: [] };
  const seen = new Set<string>();
  for (const i of issues) {
    const bucket = i.severity === "error" ? out.errors : HEALTH.has(i.code) ? out.health : i.code === "missing_equipment" ? out.equipment : out.other;
    const key = `${i.severity}|${i.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bucket.push(i.message);
  }
  return out;
}
