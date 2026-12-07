"use client";

/**
 * Eigene Übungen im Browser: aus dem lokalen Speicher sofort verfügbar (auch offline im Training),
 * danach mit der Datenbank abgeglichen. Getrennt je Konto.
 */
import { useSyncExternalStore } from "react";
import { setCustomExerciseResolver } from "@/lib/domain/exercises/custom-resolver";
import { CUSTOM_SELECT, customRowToExercise, type CustomExerciseRow } from "@/lib/domain/exercises/custom";
import type { Exercise } from "@/lib/domain/exercises/types";
import { createClient } from "@/lib/supabase/client";

const KEY = "spotter-custom-exercises-v1";
let owner: string | null = null;
let list: Exercise[] = [];
let byId = new Map<string, Exercise>();
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  setCustomExerciseResolver({ get: (id) => byId.get(id), list: () => list });
}

function set(next: Exercise[]) {
  list = next;
  byId = new Map(next.map((e) => [e.id, e]));
  for (const l of listeners) l();
}

export function bindCustomExercisesUser(uid: string) {
  if (owner === uid) return;
  owner = uid;
  try {
    set(JSON.parse(localStorage.getItem(`${KEY}:${uid}`) ?? "[]") as Exercise[]);
  } catch {
    set([]);
  }
  void refreshCustomExercises();
}

export async function refreshCustomExercises(): Promise<void> {
  const uid = owner;
  if (!uid) return;
  const { data, error } = await createClient().from("exercises").select(CUSTOM_SELECT).eq("owner_id", uid).order("name_de");
  if (error || !data || owner !== uid) return; // offline: lokaler Stand bleibt
  const next = (data as unknown as CustomExerciseRow[]).map(customRowToExercise);
  try {
    localStorage.setItem(`${KEY}:${uid}`, JSON.stringify(next));
  } catch {
    /* Speicher voll: nur im Speicher halten */
  }
  set(next);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const EMPTY: Exercise[] = [];
/** Eigene Übungen (inkl. archivierter); löst bei Änderungen ein Neu-Rendern aus. */
export function useCustomExercises(): Exercise[] {
  return useSyncExternalStore(subscribe, () => list, () => EMPTY);
}
