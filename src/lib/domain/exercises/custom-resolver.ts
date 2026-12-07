import type { Exercise } from "./types";

/**
 * Austauschbare Quelle für eigene Übungen (Browser-Store bzw. Server-Anfragekontext).
 * Eigenes kleines Modul, damit der Browser-Store nicht den ganzen Katalog ins Bundle zieht.
 */
export type CustomResolver = { get: (id: string) => Exercise | undefined; list: () => Exercise[] };
let resolver: CustomResolver = { get: () => undefined, list: () => [] };

export function setCustomExerciseResolver(r: CustomResolver) {
  resolver = r;
}

export function customResolver(): CustomResolver {
  return resolver;
}
