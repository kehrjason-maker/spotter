/**
 * Nicht zugeordnete Importübungen automatisch als eigene Übungen anlegen.
 *
 * - Gleicher Name (Schreibweise egal) = dieselbe Übung: innerhalb eines Imports nur einmal anlegen,
 *   vorhandene eigene Übungen wiederverwenden (archivierte werden wiederhergestellt).
 * - Name und Ausstattung kommen aus der Quelle. Zielmuskeln und Bewegung übernimmt Spotter nur von
 *   einer ausreichend ähnlichen Katalogübung und schreibt dazu, von welcher. Sonst bleiben die
 *   Zielmuskeln leer (unbekannt) statt geraten; die Notiz der Übung sagt das.
 */
import { getExercise } from "../exercises/catalog";
import type { CustomExerciseFields } from "../exercises/custom";
import type { Exercise, MovementPattern } from "../exercises/types";
import type { Muscle } from "../muscles";
import { normalize } from "../search/fuzzy";
import { customPrefillFromImport, findCustomByName, importedExerciseName, matchExercise } from "./matching";

/** Ab dieser Ähnlichkeit (0–100) übernimmt Spotter Zielmuskeln und Bewegung der ähnlichsten Übung. */
export const BORROW_MIN_SCORE = 55;

export interface AutoCustomSpec extends CustomExerciseFields {
  /** Normalisierter Name: gleiche Schlüssel = eine Übung. */
  key: string;
  /** Alle Importnamen, die auf diese Übung zeigen. */
  sourceNames: string[];
  primary: Muscle[];
  /** Katalogübung, von der Zielmuskeln und Bewegung stammen (null = unbekannt). */
  borrowedFrom: string | null;
}

export function autoCustomSpec(sourceName: string): AutoCustomSpec {
  const nameDe = importedExerciseName(sourceName);
  const similar = matchExercise(sourceName).candidates.filter((c) => c.score >= BORROW_MIN_SCORE && getExercise(c.exerciseId));
  const prefill = customPrefillFromImport(sourceName, similar);
  const from = similar.length ? getExercise(similar[0].exerciseId)! : null;
  const note = from
    ? `Beim Plan-Import automatisch angelegt. Zielmuskeln und Bewegung von „${from.nameDe}“ übernommen – bitte prüfen.`
    : "Beim Plan-Import automatisch angelegt. Zielmuskeln unbekannt – bitte ergänzen.";
  return {
    key: normalize(nameDe),
    sourceNames: [sourceName],
    nameDe,
    equipment: prefill.equipment,
    primary: prefill.primary,
    pattern: prefill.pattern as MovementPattern,
    category: from?.category ?? "strength",
    loadMode: from?.loadMode ?? "load",
    unilateral: prefill.unilateral,
    note,
    borrowedFrom: from?.id ?? null,
  };
}

export interface AutoCustomPlan {
  /** Importname → vorhandene eigene Übung. */
  reuse: Map<string, string>;
  /** Archivierte eigene Übungen, die wieder aktiv werden. */
  restore: string[];
  /** Neu anzulegen (je Name einmal). */
  create: AutoCustomSpec[];
}

/** Entscheidet für alle nicht zugeordneten Importnamen: wiederverwenden oder neu anlegen. */
export function planAutoCustom(sourceNames: readonly string[], existing: readonly Exercise[]): AutoCustomPlan {
  const reuse = new Map<string, string>();
  const restore = new Set<string>();
  const create = new Map<string, AutoCustomSpec>();
  for (const name of new Set(sourceNames)) {
    const own = findCustomByName(name, existing);
    if (own) {
      reuse.set(name, own.id);
      if (own.archived) restore.add(own.id);
      continue;
    }
    const spec = autoCustomSpec(name);
    const same = create.get(spec.key);
    if (same) same.sourceNames.push(name);
    else create.set(spec.key, spec);
  }
  return { reuse, restore: [...restore], create: [...create.values()] };
}
