"use client";

/** Auswahl beim Erfassen (Ernährung 2.0) je Person, Tag und Mahlzeit im Gerät gesichert. */
import { useCallback, useSyncExternalStore } from "react";
import { parseStoredSelection, type SelectionItem } from "@/lib/domain/nutrition/selection";

import type { FoodItem } from "@/lib/domain/nutrition/diary";

export const STORE_PREFIX = "spotter-selection-v1:";

// Suchtreffer je Begriff und Seite für die Sitzung (zurück zur vorherigen Suche ohne neue Anfrage).
export const pageCache = new Map<string, { items: FoodItem[]; hasMore: boolean }>();
export function cachePage(key: string, v: { items: FoodItem[]; hasMore: boolean }) {
  pageCache.set(key, v);
  if (pageCache.size > 60) pageCache.delete(pageCache.keys().next().value as string);
}

// Auswahl je Person, Tag und Mahlzeit im Gerät (übersteht Neuladen und Methodenwechsel).
const selections = new Map<string, SelectionItem[]>();
const selListeners = new Set<() => void>();
const EMPTY_SEL: SelectionItem[] = [];
function readSelection(key: string): SelectionItem[] {
  let v = selections.get(key);
  if (!v) {
    try {
      const raw = localStorage.getItem(key);
      v = raw ? parseStoredSelection(JSON.parse(raw)) : EMPTY_SEL;
    } catch {
      v = EMPTY_SEL;
    }
    selections.set(key, v);
  }
  return v;
}
function writeSelection(key: string, items: SelectionItem[]) {
  selections.set(key, items);
  try {
    if (items.length) localStorage.setItem(key, JSON.stringify(items));
    else localStorage.removeItem(key);
  } catch {
    /* Speicher voll/gesperrt: Auswahl bleibt bis zum Schließen erhalten */
  }
  selListeners.forEach((l) => l());
}
export const subscribeSel = (l: () => void) => {
  selListeners.add(l);
  return () => selListeners.delete(l);
};

export function useSelection(storeKey: string) {
  const items = useSyncExternalStore(subscribeSel, () => readSelection(storeKey), () => EMPTY_SEL);
  const set = useCallback((next: SelectionItem[] | ((prev: SelectionItem[]) => SelectionItem[])) => {
    const prev = readSelection(storeKey);
    writeSelection(storeKey, typeof next === "function" ? next(prev) : next);
  }, [storeKey]);
  return [items, set] as const;
}

/** Abmelden: gesicherte Auswahlen und Suchtreffer (enthalten eigene Lebensmittel) entfernen. */
export function clearSelections() {
  selections.clear();
  pageCache.clear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(STORE_PREFIX)) localStorage.removeItem(k);
  } catch {
    /* ignorieren */
  }
  selListeners.forEach((l) => l());
}
