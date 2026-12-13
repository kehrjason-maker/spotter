import { search, type SearchDoc } from "../search/fuzzy";
import { ALL_EXERCISES, customExercises } from "./catalog";
import type { Exercise } from "./types";

/** Gepflegte Kernübungen (vollständige deutsche Inhalte) stehen bei gleicher Trefferqualität vorne. */
const CORE_BOOST = 2;
/** Dehnübungen (Mobilität) erscheinen bei gleicher Trefferqualität nach Kraftübungen („Bizeps“ → Curls vor Bizepsdehnung). */
const MOBILITY_PENALTY = -4;

const DOCS: SearchDoc<Exercise>[] = ALL_EXERCISES.map((e) => ({
  item: e,
  primary: [e.nameDe, e.nameEn],
  secondary: e.synonyms,
  boost: (e.source ? 0 : CORE_BOOST) + (e.category === "mobility" ? MOBILITY_PENALTY : 0),
}));

export function searchExercises(query: string, opts: { limit?: number; extra?: Exercise[]; usage?: Record<string, number> } = {}) {
  // Eigene Übungen des Nutzers (ohne archivierte) werden immer mitdurchsucht.
  const extra = [...(opts.extra ?? []), ...customExercises().filter((e) => !e.archived)];
  opts = { ...opts, extra };
  const docs = opts.extra?.length
    ? [...opts.extra.map((e) => ({ item: e, primary: [e.nameDe, e.nameEn], secondary: e.synonyms, boost: CORE_BOOST })), ...DOCS]
    : DOCS;
  const withBoost = opts.usage
    ? docs.map((d) => ({ ...d, boost: (d.boost ?? 0) + Math.min(5, Math.log2(1 + (opts.usage?.[d.item.id] ?? 0))) }))
    : docs;
  return search(withBoost, query, opts.limit ?? 20).map((r) => r.item);
}
