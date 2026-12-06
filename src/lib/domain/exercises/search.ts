import { search, type SearchDoc } from "../search/fuzzy";
import { EXERCISES } from "./catalog";
import type { Exercise } from "./types";

const DOCS: SearchDoc<Exercise>[] = EXERCISES.map((e) => ({
  item: e,
  primary: [e.nameDe, e.nameEn],
  secondary: e.synonyms,
}));

export function searchExercises(query: string, opts: { limit?: number; extra?: Exercise[]; usage?: Record<string, number> } = {}) {
  const docs = opts.extra?.length
    ? [...DOCS, ...opts.extra.map((e) => ({ item: e, primary: [e.nameDe, e.nameEn], secondary: e.synonyms }))]
    : DOCS;
  const withBoost = opts.usage
    ? docs.map((d) => ({ ...d, boost: Math.min(5, Math.log2(1 + (opts.usage?.[d.item.id] ?? 0))) }))
    : docs;
  return search(withBoost, query, opts.limit ?? 20).map((r) => r.item);
}
