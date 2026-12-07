import "server-only";
import { cache } from "react";
import { AsyncLocalStorage } from "node:async_hooks";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { setCustomExerciseResolver } from "@/lib/domain/exercises/custom-resolver";
import { CUSTOM_SELECT, customRowToExercise, isCustomId, type CustomExerciseRow } from "@/lib/domain/exercises/custom";
import type { Exercise } from "@/lib/domain/exercises/types";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * Eigene Übungen gelten nur innerhalb einer Anfrage. Der Katalog fragt sie über diesen Kontext ab,
 * damit nie Übungen eines anderen Nutzers sichtbar werden (kein globaler Zustand auf dem Server).
 */
const scope = new AsyncLocalStorage<Map<string, Exercise>>();
setCustomExerciseResolver({
  get: (id) => scope.getStore()?.get(id),
  list: () => [...(scope.getStore()?.values() ?? [])],
});

async function getCustomExercisesUncached(db: Db, userId: string): Promise<Exercise[]> {
  const { data, error } = await db.from("exercises").select(CUSTOM_SELECT).eq("owner_id", userId).order("name_de");
  if (error || !data) return [];
  return (data as unknown as CustomExerciseRow[]).map(customRowToExercise);
}

/** Führt `fn` mit den eigenen Übungen des Nutzers im Katalog aus (Server-Aktionen, Auswertungen). */
export async function withCustomExercises<T>(db: Db, userId: string, fn: () => Promise<T>): Promise<T> {
  const list = await getCustomExercises(db, userId);
  return scope.run(new Map(list.map((e) => [e.id, e])), fn);
}

/** Name einer Übung inkl. eigener Übungen (für Server-Seiten ohne Anfragekontext). */
export function exerciseLookup(custom: Exercise[]) {
  const map = new Map(custom.map((e) => [e.id, e]));
  return (id: string): Exercise | undefined => getExercise(id) ?? map.get(id);
}

/** Prüft, ob alle IDs bekannt sind; eigene Übungen nur, wenn sie dem Nutzer gehören (RLS). */
export async function unknownExerciseIds(db: Db, ids: string[]): Promise<string[]> {
  const custom = [...new Set(ids.filter((id) => !getExercise(id) && isCustomId(id)))];
  const unknown = ids.filter((id) => !getExercise(id) && !isCustomId(id));
  if (custom.length) {
    const { data } = await db.from("exercises").select("id").in("id", custom);
    const found = new Set((data ?? []).map((r) => r.id));
    unknown.push(...custom.filter((id) => !found.has(id)));
  }
  return [...new Set(unknown)];
}

/** Je Anfrage nur einmal geladen (mehrere Komponenten derselben Seite teilen das Ergebnis). */
export const getCustomExercises = cache(getCustomExercisesUncached);
