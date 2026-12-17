"use client";

/**
 * Daten eines Ernährungstags im Browser (Ernährung 2.0).
 *
 * Die Übersicht bringt den Tag vom Server mit und legt ihn hier ab. Mahlzeitendetail und
 * Tagesanalyse lesen denselben Stand sofort (kein Laden beim Öffnen) und aktualisieren im
 * Hintergrund. Wasser, Aktivitäten und Notizen ändern den Stand hier zuerst (optimistisch) und
 * nehmen die Änderung zurück, wenn der Server sie ablehnt. Tagebucheinträge laufen weiter über die
 * Warteschlange (store.ts) und werden beim Lesen mit dem Serverstand zusammengeführt.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { NutritionDayData } from "@/lib/domain/nutrition/day-data";
import type { DiaryEntry } from "@/lib/domain/nutrition/diary";
import { getNutritionDay } from "@/server/nutrition-actions";

const days = new Map<string, NutritionDayData>();
const listeners = new Set<() => void>();
const loading = new Map<string, Promise<void>>();
const seeded = new Map<string, NutritionDayData>();

function emit() {
  for (const l of listeners) l();
}

export function seedDay(day: NutritionDayData) {
  const cur = days.get(day.date);
  if (cur === day) return;
  days.set(day.date, reconcile(day));
  if (days.size > 40) days.delete(days.keys().next().value as string);
  emit();
}

export function readDay(date: string): NutritionDayData | null {
  return days.get(date) ?? null;
}

/** Ändert den Stand eines Tags (optimistisch); gibt eine Funktion zum Zurücknehmen zurück. */
export function patchDay(date: string, f: (d: NutritionDayData) => NutritionDayData): () => void {
  const before = days.get(date);
  if (!before) return () => undefined;
  days.set(date, f(before));
  emit();
  return () => {
    days.set(date, before);
    emit();
  };
}

/** Übernimmt eine Einstellung für alle geladenen Tage (Einstellungen gelten tagesübergreifend). */
export function patchAllDays(f: (d: NutritionDayData) => NutritionDayData) {
  for (const [k, v] of days) days.set(k, f(v));
  emit();
}

export function refreshDay(date: string): Promise<void> {
  const running = loading.get(date);
  if (running) return running;
  const p = getNutritionDay(date)
    .then((res) => {
      if (res.ok) seedDay(res.day);
      else throw new Error(res.message);
    })
    .finally(() => loading.delete(date));
  loading.set(date, p);
  return p;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Tag lesen; lädt nach, wenn nichts vorliegt, und aktualisiert sonst im Hintergrund. */
export function useNutritionDay(date: string, initial?: NutritionDayData | null): { day: NutritionDayData | null; error: string | null; reload: () => void } {
  // Serverstand der Seite übernehmen (neuer Stand ersetzt den alten).
  if (initial && days.get(date) !== initial && (!days.has(date) || seeded.get(date) !== initial)) {
    seeded.set(date, initial);
    days.set(date, reconcile(initial));
  }
  const day = useSyncExternalStore(
    subscribe,
    () => days.get(date) ?? null,
    () => initial ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    refreshDay(date).catch((e: Error) => setError(e.message || "Daten konnten nicht geladen werden."));
  }, [date]);
  useEffect(() => {
    if (!initial) refreshDay(date).catch((e: Error) => setError(e.message || "Daten konnten nicht geladen werden."));
  }, [initial, date]);
  return { day, error, reload: load };
}

/**
 * Gerade übertragene Einträge (letzte Minute). Ein Tag, dessen Laden vor dem Abschluss der Übertragung
 * begann, kommt sonst ohne sie zurück: Die Warteschlange ist dann schon leer, der Serverstand alt.
 */
const recentSynced = new Map<string, { entry: DiaryEntry; at: number }>();
const RECENT_MS = 60_000;

function reconcile(day: NutritionDayData): NutritionDayData {
  const now = Date.now();
  let entries = day.entries;
  for (const [id, r] of recentSynced) {
    if (now - r.at > RECENT_MS) {
      recentSynced.delete(id);
      continue;
    }
    const server = entries.find((e) => e.id === id);
    if (server && Date.parse(server.updatedAt) >= Date.parse(r.entry.updatedAt)) continue;
    if (!server && r.entry.date !== day.date) continue;
    entries = entries.filter((e) => e.id !== id);
    if (r.entry.date === day.date && !r.entry.deletedAt) entries = [...entries, r.entry];
  }
  return entries === day.entries ? day : { ...day, entries };
}

/** Übernimmt übertragene Tagebucheinträge in die geladenen Tage (siehe reconcile). */
export function mergeSyncedEntries(entries: DiaryEntry[]) {
  if (!entries.length) return;
  const at = Date.now();
  for (const e of entries) recentSynced.set(e.id, { entry: e, at });
  let changed = false;
  for (const [k, d] of days) {
    const next = reconcile(d);
    if (next !== d) {
      days.set(k, next);
      changed = true;
    }
  }
  if (changed) emit();
}

/** Abmelden: keine Tagesdaten der vorherigen Person behalten. */
export function clearDays() {
  days.clear();
  recentSynced.clear();
  seeded.clear();
  emit();
}
