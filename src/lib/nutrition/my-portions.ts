"use client";

/** Eigene Portionen im Browser: einmal je Sitzung geladen, danach lokal aktualisiert. Offline: nur Standardportionen. */
import { useEffect, useSyncExternalStore } from "react";
import type { UserPortion } from "@/lib/domain/nutrition/portions";
import { addMyPortion, deleteMyPortion, listMyPortions } from "@/server/portion-actions";

let list: UserPortion[] = [];
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (next: UserPortion[]) => {
  list = next;
  for (const l of listeners) l();
};

/** Früh laden (beim Öffnen des Hinzufügen-Blatts), damit die Vorauswahl eigene Portionen kennt. */
export function preloadMyPortions() {
  void load();
}

function load() {
  loading ??= listMyPortions()
    .then(set)
    .catch(() => {
      loading = null; // später erneut versuchen
    });
  return loading;
}

const EMPTY: UserPortion[] = [];
export function useMyPortions(): UserPortion[] {
  useEffect(() => {
    void load();
  }, []);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => list,
    () => EMPTY,
  );
}

export async function saveMyPortion(foodKey: string, label: string, grams: number) {
  const res = await addMyPortion({ foodKey, label, grams });
  if (res.ok) set([...list.filter((p) => !(p.foodKey === foodKey && p.label === res.portion.label)), res.portion]);
  return res;
}

export async function removeMyPortion(id: string) {
  const res = await deleteMyPortion(id);
  if (res.ok) set(list.filter((p) => p.id !== id));
  return res;
}
