/**
 * Plan-Import: gemeinsames Zwischenformat aller Quellen.
 *
 * Alle Felder, die eine Quelle nicht liefert, bleiben `null` (unbekannt) und werden
 * nie erfunden. Ergänzungen durch Spotter passieren erst im Entwurf (`draft.ts`) und
 * sind dort als solche markiert.
 */

export const IMPORT_SOURCES = ["alpha_progression", "hevy_api", "hevy_csv", "strong_csv", "spotter", "text", "csv", "json"] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

export const IMPORT_SOURCE_LABELS_DE: Record<ImportSource, string> = {
  alpha_progression: "Alpha Progression (Freigabelink)",
  hevy_api: "Hevy (offizielle API)",
  hevy_csv: "Hevy (CSV-Export)",
  strong_csv: "Strong (CSV-Export)",
  spotter: "Spotter (Freigabelink)",
  text: "Eingefügter Text",
  csv: "CSV-Datei",
  json: "JSON-Datei",
};

export interface ImportedExercise {
  /** Name, wie er in der Quelle steht (nicht vertrauenswürdig, nur Anzeige und Zuordnung). */
  name: string;
  /** Spotter-Übungs-ID, falls die Quelle sie direkt liefert (Spotter-Freigabe/-Export). */
  exerciseId?: string | null;
  sets: number | null;
  repMin: number | null;
  repMax: number | null;
  rir: number | null;
  rpe: number | null;
  restSeconds: number | null;
  notes: string | null;
  /** Gleicher Schlüssel bei direkt aufeinanderfolgenden Übungen = Supersatz. */
  supersetKey: string | null;
  weightKg: number | null;
  warmupSets: number | null;
  /** Anzahl Drop-Sätze bzw. Sätze bis zum Muskelversagen laut Quelle. */
  dropSets: number;
  failureSets: number;
  /** Zeitvorgabe je Satz (Halteübungen). */
  durationSeconds: number | null;
}

export interface ImportedDay {
  name: string | null;
  /** 0 = Montag … 6 = Sonntag */
  weekday: number | null;
  exercises: ImportedExercise[];
}

export interface ImportedPlan {
  source: ImportSource;
  name: string | null;
  days: ImportedDay[];
  /** Hinweise des Parsers (z. B. ignorierte Zeilen), für den Nutzer sichtbar. */
  notes: string[];
  /** Angaben, die diese Quelle grundsätzlich nicht liefert. */
  unavailable: string[];
}

export function emptyExercise(name: string): ImportedExercise {
  return {
    name,
    exerciseId: null,
    sets: null,
    repMin: null,
    repMax: null,
    rir: null,
    rpe: null,
    restSeconds: null,
    notes: null,
    supersetKey: null,
    weightKg: null,
    warmupSets: null,
    dropSets: 0,
    failureSets: 0,
    durationSeconds: null,
  };
}

/** Größenbegrenzungen für alle Importwege (Schutz vor übergroßen Eingaben). */
export const IMPORT_LIMITS = {
  maxTextChars: 50_000,
  maxFileBytes: 512 * 1024,
  maxHtmlBytes: 1024 * 1024,
  maxDays: 7,
  maxExercisesPerDay: 15,
  maxNameChars: 120,
  maxNoteChars: 500,
} as const;

/** Entfernt Steuerzeichen, kürzt und trimmt freien Text aus fremden Quellen. */
export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
