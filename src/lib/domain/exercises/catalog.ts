import { EXERCISES } from "./catalog-core";
import { customResolver } from "./custom-resolver";
import { LIBRARY_EXERCISES } from "./library-data";
import { GYM_EXERCISES } from "./catalog-gym";
import { SUPERSEDED_BY } from "./duplicates";
import type { Exercise } from "./types";

/**
 * EXERCISES: gepflegter Spotter-Kernkatalog (vollständige deutsche Inhalte, vom Plan-Generator genutzt).
 * ALL_EXERCISES: Kernkatalog + gemeinfreie Bibliothek (Suche, eigene Pläne, Import, Training).
 * Eigene Übungen der Nutzer kommen über einen austauschbaren Resolver dazu:
 * im Browser aus dem lokalen Speicher, auf dem Server je Anfrage (siehe src/server/custom-exercises.ts).
 */
export { EXERCISES };

/** Jede ID, auch zusammengeführte Dubletten (bleiben für Verlauf, Pläne und Importe auflösbar). */
const EVERY_EXERCISE: Exercise[] = [...EXERCISES, ...GYM_EXERCISES, ...LIBRARY_EXERCISES];
const BY_ID = new Map(EVERY_EXERCISE.map((e) => [e.id, e]));

// Namen der Dubletten werden Synonyme der kanonischen Übung, damit die Suche sie weiterhin findet.
const MERGED_NAMES = new Map<string, string[]>();
for (const [dup, canonical] of Object.entries(SUPERSEDED_BY)) {
  const d = BY_ID.get(dup);
  if (d) MERGED_NAMES.set(canonical, [...(MERGED_NAMES.get(canonical) ?? []), d.nameDe, d.nameEn, ...d.synonyms]);
}
for (const [canonical, names] of MERGED_NAMES) {
  const c = BY_ID.get(canonical);
  if (!c) continue;
  const own = new Set([c.nameDe, c.nameEn, ...c.synonyms].map((n) => n.toLowerCase()));
  BY_ID.set(canonical, { ...c, synonyms: [...c.synonyms, ...[...new Set(names)].filter((n) => !own.has(n.toLowerCase()))] });
}
for (const dup of Object.keys(SUPERSEDED_BY)) {
  const d = BY_ID.get(dup);
  if (d) BY_ID.set(dup, { ...d, supersededBy: SUPERSEDED_BY[dup] });
}

/** Sichtbarer Katalog: Kernkatalog, Studiogeräte und Bibliothek ohne zusammengeführte Dubletten. */
export const ALL_EXERCISES: Exercise[] = EVERY_EXERCISE.filter((e) => !SUPERSEDED_BY[e.id]).map((e) => BY_ID.get(e.id)!);

export { setCustomExerciseResolver } from "./custom-resolver";

/** Eigene Übungen des aktuellen Nutzers (Browser) bzw. der aktuellen Anfrage (Server). */
export function customExercises(): Exercise[] {
  return customResolver().list();
}

export function getExercise(id: string): Exercise | undefined {
  return BY_ID.get(id) ?? customResolver().get(id);
}

export { loadModeOf } from "./load-mode";
export { canonicalExerciseId, exerciseFamily } from "./duplicates";

export function requireExercise(id: string): Exercise {
  const ex = getExercise(id);
  if (!ex) throw new Error(`Unbekannte Übung: ${id}`);
  return ex;
}
