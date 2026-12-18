/**
 * Ordnen und Filtern von Suchtreffern (Ernährung 2.0).
 *
 * Die Datenbank liefert Treffer nach Relevanz. Hier kommen die persönlichen Signale dazu:
 * häufig und zuletzt verwendete Lebensmittel, Favoriten, eigene Lebensmittel. Doppelte Treffer
 * (gleiches Lebensmittel aus mehreren Quellen) erscheinen nur einmal.
 */
import { normalize } from "@/lib/domain/search/fuzzy";
import type { DiaryEntry, FoodItem } from "./diary";
import { foodKey } from "./portions";

export const FOOD_FILTERS = ["all", "favorites", "own", "basic", "products"] as const;
export type FoodFilter = (typeof FOOD_FILTERS)[number];
export const FOOD_FILTER_LABELS: Record<FoodFilter, string> = {
  all: "Alle",
  favorites: "Favoriten",
  own: "Eigene",
  basic: "Grundlebensmittel",
  products: "Produkte",
};

export const FOOD_SORTS = ["relevance", "frequent", "recent", "favorites"] as const;
export type FoodSort = (typeof FOOD_SORTS)[number];
export const FOOD_SORT_LABELS: Record<FoodSort, string> = {
  relevance: "Relevanz",
  frequent: "Häufig verwendet",
  recent: "Zuletzt verwendet",
  favorites: "Favoriten",
};

export type FoodKind = "own" | "basic" | "product";

export function foodKind(f: Pick<FoodItem, "id" | "source">): FoodKind {
  if (f.source === "user") return "own";
  if (f.source === "spotter_curated" && !f.id) return "basic";
  return "product";
}

export interface Usage {
  uses: number;
  /** ISO-Zeitpunkt der letzten Verwendung. */
  lastAt: string;
}

const nameKey = (name: string) => `name:${normalize(name)}`;

/** Verwendung je Lebensmittel aus den letzten Tagebucheinträgen (beliebige Reihenfolge). */
export function usageIndex(entries: (Pick<DiaryEntry, "foodId" | "name" | "updatedAt" | "deletedAt"> & { uses?: number })[]): Map<string, Usage> {
  const map = new Map<string, Usage>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    for (const k of [e.foodId ? `food:${e.foodId}` : null, nameKey(e.name)]) {
      if (!k) continue;
      const u = map.get(k);
      const n = e.uses ?? 1;
      if (!u) map.set(k, { uses: n, lastAt: e.updatedAt });
      else {
        u.uses += n;
        if (e.updatedAt > u.lastAt) u.lastAt = e.updatedAt;
      }
    }
  }
  return map;
}

/** Verwendung eines Lebensmittels: über die ID, sonst über den Namen, wie er im Tagebuch steht. */
export function usageOf(f: Pick<FoodItem, "id" | "name" | "brand">, idx: Map<string, Usage>): Usage | null {
  if (f.id) {
    const byId = idx.get(`food:${f.id}`);
    if (byId) return byId;
  }
  return idx.get(nameKey(f.brand ? `${f.name} (${f.brand})` : f.name)) ?? (f.id ? null : (idx.get(nameKey(f.name)) ?? null));
}

/** Gleiches Lebensmittel nur einmal (erste Fundstelle gewinnt, sie hat die höchste Relevanz). */
export function dedupeFoods(items: FoodItem[]): FoodItem[] {
  const seen = new Set<string>();
  const out: FoodItem[] = [];
  for (const f of items) {
    const keys = [foodKey(f), f.barcode ? `ean:${f.barcode}` : null].filter((k): k is string => !!k);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(f);
  }
  return out;
}

export function rankFoods(
  items: FoodItem[],
  opts: { filter: FoodFilter; sort: FoodSort; favorites: Set<string>; usage: Map<string, Usage> },
): FoodItem[] {
  const list = dedupeFoods(items).filter((f) => {
    switch (opts.filter) {
      case "favorites":
        return opts.favorites.has(foodKey(f));
      case "own":
        return foodKind(f) === "own";
      case "basic":
        return foodKind(f) === "basic";
      case "products":
        return foodKind(f) === "product";
      default:
        return true;
    }
  });
  const pos = new Map(list.map((f, i) => [f, i]));
  const u = (f: FoodItem) => usageOf(f, opts.usage);
  const fav = (f: FoodItem) => (opts.favorites.has(foodKey(f)) ? 1 : 0);
  const byPos = (a: FoodItem, b: FoodItem) => (pos.get(a) ?? 0) - (pos.get(b) ?? 0);
  const sorted = [...list];
  switch (opts.sort) {
    case "frequent":
      sorted.sort((a, b) => (u(b)?.uses ?? 0) - (u(a)?.uses ?? 0) || byPos(a, b));
      break;
    case "recent":
      sorted.sort((a, b) => (u(b)?.lastAt ?? "").localeCompare(u(a)?.lastAt ?? "") || byPos(a, b));
      break;
    case "favorites":
      sorted.sort((a, b) => fav(b) - fav(a) || byPos(a, b));
      break;
    default:
      // Relevanz: Bereits verwendete oder favorisierte Treffer zuerst (häufigste vorn), sonst Reihenfolge der Suche.
      sorted.sort((a, b) => {
        const sa = (u(a)?.uses ?? 0) + fav(a) * 3;
        const sb = (u(b)?.uses ?? 0) + fav(b) * 3;
        return Number(sb > 0) - Number(sa > 0) || (sa > 0 && sb > 0 ? sb - sa : 0) || byPos(a, b);
      });
  }
  return sorted;
}

/** Suchbegriff für den Verlauf: getrimmt, ohne doppelte Leerzeichen; Vergleich ohne Groß/Klein und Umlaute. */
export function historyQuery(raw: string): { query: string; norm: string } | null {
  const query = raw.trim().replace(/\s+/g, " ").slice(0, 80);
  const norm = normalize(query).slice(0, 80);
  if (query.length < 2 || norm.length < 2) return null;
  return { query, norm };
}

export const SEARCH_HISTORY_LIMIT = 15;
