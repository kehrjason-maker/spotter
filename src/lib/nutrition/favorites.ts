"use client";

/**
 * Favoriten und Suchverlauf im Browser: einmal je Sitzung geladen, Änderungen sofort sichtbar
 * (optimistisch) und bei Fehlern zurückgenommen.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { FoodItem } from "@/lib/domain/nutrition/diary";
import { SEARCH_HISTORY_LIMIT, historyQuery } from "@/lib/domain/nutrition/food-ranking";
import { getSearchHistory, listFavorites, recordSearch, removeSearch, setFavorite } from "@/server/nutrition-actions";

type Fav = { key: string; food: FoodItem };

let favs: Fav[] = [];
let favLoad: Promise<void> | null = null;
let history: string[] = [];
let historyLoad: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function loadFavs() {
  favLoad ??= listFavorites()
    .then((f) => {
      favs = f;
      emit();
    })
    .catch(() => {
      favLoad = null;
    });
  return favLoad;
}

function loadHistory() {
  historyLoad ??= getSearchHistory()
    .then((h) => {
      history = h;
      emit();
    })
    .catch(() => {
      historyLoad = null;
    });
  return historyLoad;
}

const EMPTY_F: Fav[] = [];
const EMPTY_H: string[] = [];

export function useFavorites(): Fav[] {
  useEffect(() => {
    void loadFavs();
  }, []);
  return useSyncExternalStore(subscribe, () => favs, () => EMPTY_F);
}

export function useSearchHistory(): string[] {
  useEffect(() => {
    void loadHistory();
  }, []);
  return useSyncExternalStore(subscribe, () => history, () => EMPTY_H);
}

export async function toggleFavorite(key: string, food: FoodItem, on: boolean): Promise<string | null> {
  const before = favs;
  favs = on ? [{ key, food }, ...favs.filter((f) => f.key !== key)] : favs.filter((f) => f.key !== key);
  emit();
  const res = await setFavorite(key, on ? food : null, on).catch(() => ({ ok: false as const, message: "Keine Verbindung." }));
  if (!res.ok) {
    favs = before;
    emit();
    return res.message;
  }
  return null;
}

/** Suchbegriff merken: sofort vorn in der Liste, ohne Duplikate (gleiche Schreibweise ohne Umlaute/Groß-Klein). */
export function rememberSearch(raw: string) {
  const q = historyQuery(raw);
  if (!q) return;
  history = [q.query, ...history.filter((h) => historyQuery(h)?.norm !== q.norm)].slice(0, SEARCH_HISTORY_LIMIT);
  emit();
  void recordSearch(q.query).catch(() => undefined);
}

export function forgetSearch(raw: string) {
  const q = historyQuery(raw);
  if (!q) return;
  history = history.filter((h) => historyQuery(h)?.norm !== q.norm);
  emit();
  void removeSearch(q.query).catch(() => undefined);
}

/** Abmelden: nichts von der vorherigen Person behalten. */
export function clearFoodPrefs() {
  favs = [];
  history = [];
  favLoad = null;
  historyLoad = null;
  emit();
}
