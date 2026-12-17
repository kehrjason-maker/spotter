import "server-only";
import { catalogQuery } from "@/lib/domain/nutrition/catalog-search";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiaryEntry, FoodItem, MealSlot } from "@/lib/domain/nutrition/diary";
import { search, tokens } from "@/lib/domain/search/fuzzy";

type Db = SupabaseClient;

export const FOOD_SELECT =
  "id, name, brand, barcode, basis, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g, saturated_fat_g, salt_g, source, data_quality, off_serving, food_portions(label, grams, is_estimate)";

export interface FoodRow {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  basis: "100g" | "100ml";
  kcal: number | string | null;
  protein_g: number | string | null;
  carbs_g: number | string | null;
  fat_g: number | string | null;
  fiber_g: number | string | null;
  sugar_g: number | string | null;
  saturated_fat_g: number | string | null;
  salt_g: number | string | null;
  source: FoodItem["source"];
  data_quality: FoodItem["quality"];
  off_serving?: number | null;
  food_portions?: { label: string; grams: number | string; is_estimate: boolean }[];
}

const num = (v: number | string | null) => (v === null ? null : Number(v));

export function rowToFood(r: FoodRow): FoodItem {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    basis: r.basis,
    per100: {
      kcal: num(r.kcal),
      proteinG: num(r.protein_g),
      carbsG: num(r.carbs_g),
      fatG: num(r.fat_g),
      fiberG: num(r.fiber_g),
      sugarG: num(r.sugar_g),
      saturatedFatG: num(r.saturated_fat_g),
      saltG: num(r.salt_g),
    },
    portions: r.off_serving
      ? [{ label: "1 Portion", grams: Number(r.off_serving), estimated: false }]
      : (r.food_portions ?? []).map((p) => ({ label: p.label, grams: Number(p.grams), estimated: p.is_estimate })),
    source: r.source,
    quality: r.data_quality,
  };
}

const ENTRY_SELECT =
  "id, logged_date, meal_slot, meal_label, food_id, name_snapshot, amount_g, quantity, portion_label, kcal, protein_g, carbs_g, fat_g, fiber_g, client_updated_at, deleted_at";

interface EntryRow {
  id: string;
  logged_date: string;
  meal_slot: MealSlot;
  meal_label: string | null;
  food_id: string | null;
  name_snapshot: string;
  amount_g: number | string | null;
  quantity: number | string | null;
  portion_label: string | null;
  kcal: number | string | null;
  protein_g: number | string | null;
  carbs_g: number | string | null;
  fat_g: number | string | null;
  fiber_g: number | string | null;
  client_updated_at: string;
  deleted_at: string | null;
}

export function rowToEntry(r: EntryRow): DiaryEntry {
  return {
    id: r.id,
    date: r.logged_date,
    slot: r.meal_slot,
    label: r.meal_label,
    foodId: r.food_id,
    name: r.name_snapshot,
    amountG: num(r.amount_g),
    quantity: num(r.quantity),
    portionLabel: r.portion_label,
    nutrients: { kcal: num(r.kcal), proteinG: num(r.protein_g), carbsG: num(r.carbs_g), fatG: num(r.fat_g), fiberG: num(r.fiber_g) },
    updatedAt: r.client_updated_at,
    deletedAt: r.deleted_at,
  };
}

/** Tagebucheinträge eines Zeitraums (inkl. gelöschter nur auf Wunsch). */
export async function getDiaryEntries(db: Db, userId: string, from: string, toInclusive: string): Promise<DiaryEntry[]> {
  const { data, error } = await db
    .from("food_logs")
    .select(ENTRY_SELECT)
    .eq("user_id", userId)
    .gte("logged_date", from)
    .lte("logged_date", toInclusive)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as EntryRow[]).map(rowToEntry);
}

/** Zuletzt erfasste, unterschiedliche Lebensmittel bzw. manuelle Einträge (für schnelles Wiedereintragen). */
export async function getRecentEntries(db: Db, userId: string, limit = 12, scan = 200): Promise<(DiaryEntry & { uses: number })[]> {
  const { data, error } = await db
    .from("food_logs")
    .select(ENTRY_SELECT)
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(scan);
  if (error) throw error;
  const seen = new Map<string, DiaryEntry & { uses: number }>();
  for (const r of (data ?? []) as EntryRow[]) {
    const key = r.food_id ?? `name:${r.name_snapshot.toLowerCase()}`;
    const hit = seen.get(key);
    if (hit) hit.uses++;
    else seen.set(key, { ...rowToEntry(r), uses: 1 });
  }
  // Häufig verwendete zuerst (Gewohnheiten), bei Gleichstand die zuletzt verwendeten; Menge = zuletzt gewählte Portion.
  return [...seen.values()].sort((a, b) => b.uses - a.uses).slice(0, limit);
}

export const FOOD_PAGE_SIZE = 25;

/**
 * Seitenweise Suche in der eigenen Datenbank (Open-Food-Facts-Daten, Spotter-Menüs, eigene Lebensmittel).
 * Reihenfolge kommt aus der Datenbank (public.search_foods): eigene Lebensmittel zuerst, dann Relevanz.
 * Persönliche Signale (häufig, Favoriten) ordnet der Client (food-ranking.ts).
 */
export async function foodSearchPage(supabase: SupabaseClient, query: string, offset = 0): Promise<{ items: FoodItem[]; hasMore: boolean }> {
  const q = catalogQuery(query);
  if (q.length < 2) return { items: [], hasMore: false };
  if (/^\d{8,14}$/.test(q)) {
    if (offset > 0) return { items: [], hasMore: false };
    const { data } = await supabase.from("foods").select(FOOD_SELECT).eq("barcode", q).limit(5);
    return { items: ((data ?? []) as FoodRow[]).map(rowToFood), hasMore: false };
  }
  const { data, error } = await supabase.rpc("search_foods", { term: q, p_limit: FOOD_PAGE_SIZE + 1, p_offset: offset }).select(FOOD_SELECT);
  if (error) {
    console.error("foodSearchPage", error.message);
    throw new Error("search_failed");
  }
  const rows = (data ?? []) as FoodRow[];
  const own = rows.filter((r) => r.source === "user");
  const shared = rows.filter((r) => r.source !== "user");
  return { items: [...own, ...shared.slice(0, FOOD_PAGE_SIZE)].map(rowToFood), hasMore: shared.length > FOOD_PAGE_SIZE };
}

/**
 * Suche für die KI-Erfassung und Rezepte: erste Seite, fehlertolerant nachsortiert.
 * Treffer mit allen Suchwörtern zuerst (`all`).
 */
export async function rankedFoodSearch(supabase: SupabaseClient, query: string): Promise<(FoodItem & { all?: boolean })[]> {
  const q = catalogQuery(query);
  if (q.length < 2) return [];
  let foods: FoodItem[];
  try {
    foods = (await foodSearchPage(supabase, q)).items;
  } catch {
    return [];
  }
  const ranked = search(
    foods.map((f) => ({
      item: f,
      primary: [f.brand ? `${f.brand} ${f.name}` : f.name, f.name],
      secondary: [f.brand ?? ""],
      // Eigene Lebensmittel leicht bevorzugen.
      boost: f.source === "user" ? 2 : 0,
    })),
    q,
    25,
  );
  if (!ranked.length) return foods.slice(0, 20).map((item) => ({ ...item, all: false }));
  const qt = tokens(q);
  return ranked
    .map((r) => ({
      ...r,
      all: qt.every((t) => tokens(`${r.item.brand ?? ""} ${r.item.name}`).some((w) => w.startsWith(t.slice(0, Math.max(3, t.length - 1))))),
    }))
    .sort((a, b) => Number(b.all) - Number(a.all) || b.score - a.score)
    .map((r) => ({ ...r.item, all: r.all }));
}
