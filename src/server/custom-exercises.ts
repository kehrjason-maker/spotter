import "server-only";
import { cache } from "react";
import { AsyncLocalStorage } from "node:async_hooks";
import { getExercise } from "@/lib/domain/exercises/catalog";
import { setCustomExerciseResolver } from "@/lib/domain/exercises/custom-resolver";
import { CUSTOM_SELECT, customExerciseColumns, customMuscleRows, customRowToExercise, isCustomId, MAX_CUSTOM_EXERCISES, newCustomId, type CustomExerciseRow } from "@/lib/domain/exercises/custom";
import { planAutoCustom } from "@/lib/domain/import/auto-custom";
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
export async function withCustomExercises<T>(db: Db, userId: string, fn: () => Promise<T>, opts: { fresh?: boolean } = {}): Promise<T> {
  // `fresh`: nach dem Anlegen in derselben Anfrage nicht den zwischengespeicherten Stand verwenden
  const list = opts.fresh ? await getCustomExercisesUncached(db, userId) : await getCustomExercises(db, userId);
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

export type EnsureImportedResult = { ok: true; ids: Map<string, string>; created: string[]; restored: string[] } | { ok: false; message: string };

/**
 * Legt nicht zugeordnete Importübungen als eigene Übungen an (je Name einmal) bzw. verwendet
 * vorhandene eigene Übungen gleichen Namens. Liefert Importname → Übungs-ID.
 */
export async function ensureImportedExercises(db: Db, userId: string, sourceNames: string[]): Promise<EnsureImportedResult> {
  if (!sourceNames.length) return { ok: true, ids: new Map(), created: [], restored: [] };
  const existing = await getCustomExercisesUncached(db, userId);
  const plan = planAutoCustom(sourceNames, existing);
  const fail = { ok: false as const, message: "Neue Übungen konnten nicht angelegt werden. Bitte versuche es erneut." };
  if (existing.length + plan.create.length > MAX_CUSTOM_EXERCISES)
    return { ok: false, message: `Der Import würde ${plan.create.length} neue eigene Übungen anlegen; erlaubt sind höchstens ${MAX_CUSTOM_EXERCISES} je Konto. Ordne einige Übungen zu oder entferne sie.` };

  const ids = new Map(plan.reuse);
  const rows = plan.create.map((spec) => ({ spec, id: newCustomId() }));
  if (rows.length) {
    const { error } = await db.from("exercises").insert(rows.map(({ spec, id }) => ({ id, owner_id: userId, ...customExerciseColumns(spec) })));
    if (error) return fail;
    const muscles = rows.flatMap(({ spec, id }) => customMuscleRows(id, spec.primary, []));
    if (muscles.length) {
      const { error: mErr } = await db.from("exercise_muscles").insert(muscles);
      if (mErr) {
        await removeUnusedImported(db, userId, rows.map((r) => r.id));
        return fail;
      }
    }
    for (const { spec, id } of rows) for (const n of spec.sourceNames) ids.set(n, id);
  }
  if (plan.restore.length) {
    const { error } = await db.from("exercises").update({ archived_at: null }).in("id", plan.restore).eq("owner_id", userId);
    if (error) {
      await removeUnusedImported(db, userId, rows.map((r) => r.id));
      return fail;
    }
  }
  return { ok: true, ids, created: rows.map((r) => r.id), restored: plan.restore };
}

/** Macht ein fehlgeschlagenes Anlegen rückgängig (nur gerade erst angelegte, noch unbenutzte Übungen). */
export async function removeUnusedImported(db: Db, userId: string, ids: string[]) {
  if (!ids.length) return;
  await db.from("exercises").delete().in("id", ids).eq("owner_id", userId);
}
