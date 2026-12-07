import { EXERCISES } from "./catalog-core";
import { customResolver } from "./custom-resolver";
import { LIBRARY_LOAD_MODES } from "./library-load-modes";

const CORE = new Map(EXERCISES.filter((e) => e.loadMode).map((e) => [e.id, e.loadMode!]));

/**
 * Erfassungsart einer Übung (siehe `Exercise.loadMode`), ohne die ganze Bibliothek zu laden.
 * Wird vom Workout-Speicher genutzt, der auf jeder Seite aktiv ist.
 */
export function loadModeOf(id: string): "load" | "assisted" | "time" {
  return CORE.get(id) ?? LIBRARY_LOAD_MODES[id] ?? customResolver().get(id)?.loadMode ?? "load";
}
