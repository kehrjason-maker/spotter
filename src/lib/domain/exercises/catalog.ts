import { EXERCISES } from "./catalog-core";
import { customResolver } from "./custom-resolver";
import { LIBRARY_EXERCISES } from "./library-data";
import { GYM_EXERCISES } from "./catalog-gym";
import type { Exercise } from "./types";

/**
 * EXERCISES: gepflegter Spotter-Kernkatalog (vollständige deutsche Inhalte, vom Plan-Generator genutzt).
 * ALL_EXERCISES: Kernkatalog + gemeinfreie Bibliothek (Suche, eigene Pläne, Import, Training).
 * Eigene Übungen der Nutzer kommen über einen austauschbaren Resolver dazu:
 * im Browser aus dem lokalen Speicher, auf dem Server je Anfrage (siehe src/server/custom-exercises.ts).
 */
export { EXERCISES };
export const ALL_EXERCISES: Exercise[] = [...EXERCISES, ...GYM_EXERCISES, ...LIBRARY_EXERCISES];

const BY_ID = new Map(ALL_EXERCISES.map((e) => [e.id, e]));

export { setCustomExerciseResolver } from "./custom-resolver";

/** Eigene Übungen des aktuellen Nutzers (Browser) bzw. der aktuellen Anfrage (Server). */
export function customExercises(): Exercise[] {
  return customResolver().list();
}

export function getExercise(id: string): Exercise | undefined {
  return BY_ID.get(id) ?? customResolver().get(id);
}

export { loadModeOf } from "./load-mode";

export function requireExercise(id: string): Exercise {
  const ex = getExercise(id);
  if (!ex) throw new Error(`Unbekannte Übung: ${id}`);
  return ex;
}
