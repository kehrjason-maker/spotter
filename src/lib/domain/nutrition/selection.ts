/**
 * Auswahl beim Erfassen (Ernährung 2.0): Lebensmittel werden erst gesammelt und dann gemeinsam in
 * eine Mahlzeit eingetragen.
 *
 * - Jede Position hat eine feste Eintrags-ID, die beim Hinzufügen entsteht. Mehrfaches Speichern
 *   (schnelles Tippen, Wiederholung nach Fehler) schreibt denselben Eintrag, nie ein Duplikat.
 * - Gleiches Lebensmittel = gleicher Schlüssel: erneutes Antippen entfernt es wieder (Plus ↔ Haken).
 * - Nährwerte sind Snapshots wie im Tagebuch; Mengenänderungen rechnen vom Lebensmittel (falls bekannt)
 *   oder proportional vom Snapshot.
 */
import { entryFromFood, rescaleEntry, type DiaryEntry, type FoodItem, type FoodPortion, type MealSlot } from "./diary";
import { sumNutrients, type NutrientTotals } from "./nutrients";
import { foodKey, lastUsedAmount } from "./portions";

export interface SelectionItem {
  key: string;
  /** Lebensmittel, falls bekannt (für Einheiten und genaue Neuberechnung). */
  food: FoodItem | null;
  entry: DiaryEntry;
}

export const SELECTION_LIMIT = 40;

export interface Serving {
  quantity: number;
  portion: FoodPortion | null;
}

/** Vorauswahl der Menge: zuletzt verwendet, sonst erste Portion, sonst 100 g/ml. */
export function defaultServing(food: FoodItem, portions: FoodPortion[], recent: Pick<DiaryEntry, "foodId" | "name" | "quantity" | "portionLabel" | "amountG" | "deletedAt">[]): Serving {
  const last = lastUsedAmount(food, portions, recent);
  if (last) return { quantity: last.quantity, portion: last.portionIdx >= 0 ? (portions[last.portionIdx] ?? null) : null };
  if (portions[0]) return { quantity: 1, portion: portions[0] };
  return { quantity: 100, portion: null };
}

const draftMeta = (id: string, now: string) => ({ id, date: "2000-01-01", slot: "snack" as MealSlot, label: null, now });

export function itemFromFood(food: FoodItem, serving: Serving, id: string, now: string): SelectionItem {
  return { key: foodKey(food), food, entry: entryFromFood(food, serving, draftMeta(id, now)) };
}

/** Bereits vorhandener Eintrag (z. B. „häufig verwendet“, KI-Ergebnis): neue ID, gleiche Werte. */
export function itemFromEntry(e: DiaryEntry, id: string, now: string, key?: string): SelectionItem {
  return {
    key: key ?? entryKey(e),
    food: null,
    entry: { ...e, id, updatedAt: now, deletedAt: null },
  };
}

/** Schlüssel eines Eintrags; passt zu foodKey() desselben Lebensmittels (Plus/Haken stimmen überein). */
export function entryKey(e: Pick<DiaryEntry, "foodId" | "name">): string {
  return e.foodId ? `food:${e.foodId}` : `basic:${e.name.trim().toLowerCase().replace(/\s+/g, " ")}`.slice(0, 140);
}

export function hasKey(items: SelectionItem[], key: string): boolean {
  return items.some((i) => i.key === key);
}

/** Fügt hinzu oder ersetzt (gleicher Schlüssel). Wirft bei voller Auswahl. */
export function addItem(items: SelectionItem[], item: SelectionItem): SelectionItem[] {
  const i = items.findIndex((x) => x.key === item.key);
  if (i >= 0) return items.map((x, j) => (j === i ? { ...item, entry: { ...item.entry, id: x.entry.id } } : x));
  if (items.length >= SELECTION_LIMIT) throw new Error(`Höchstens ${SELECTION_LIMIT} Lebensmittel auf einmal.`);
  return [...items, item];
}

/** Plus ↔ Haken: vorhanden → entfernen, sonst hinzufügen. */
export function toggleItem(items: SelectionItem[], item: SelectionItem): SelectionItem[] {
  return hasKey(items, item.key) ? removeItem(items, item.key) : addItem(items, item);
}

export function removeItem(items: SelectionItem[], key: string): SelectionItem[] {
  return items.filter((i) => i.key !== key);
}

/** Menge einer Position ändern. ID bleibt. */
export function updateServing(items: SelectionItem[], key: string, serving: Serving, now: string): SelectionItem[] {
  return items.map((i) => {
    if (i.key !== key) return i;
    if (i.food) return { ...i, entry: entryFromFood(i.food, serving, draftMeta(i.entry.id, now)) };
    const grams = serving.portion ? serving.quantity * serving.portion.grams : serving.quantity;
    return { ...i, entry: rescaleEntry(i.entry, grams, now, serving.portion ? { quantity: serving.quantity, label: serving.portion.label } : null) };
  });
}

export function selectionTotals(items: SelectionItem[]): NutrientTotals {
  return sumNutrients(items.map((i) => ({ ...i.entry.nutrients, sugarG: null, saturatedFatG: null, saltG: null })));
}

/** Einträge für die Mahlzeit. IDs bleiben (idempotent), Zeitstempel ist der Speicherzeitpunkt. */
export function finalizeSelection(items: SelectionItem[], meta: { date: string; slot: MealSlot; label: string | null; now: string }): DiaryEntry[] {
  return items.map((i) => ({
    ...i.entry,
    date: meta.date,
    slot: meta.slot,
    label: meta.slot === "custom" ? meta.label : null,
    updatedAt: meta.now,
    deletedAt: null,
  }));
}

/** Gespeicherte Auswahl prüfen (localStorage kann veraltet oder beschädigt sein). */
export function parseStoredSelection(raw: unknown): SelectionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (i): i is SelectionItem =>
        !!i &&
        typeof i === "object" &&
        typeof (i as SelectionItem).key === "string" &&
        !!(i as SelectionItem).entry &&
        typeof (i as SelectionItem).entry.id === "string" &&
        typeof (i as SelectionItem).entry.name === "string" &&
        typeof (i as SelectionItem).entry.nutrients === "object",
    )
    .slice(0, SELECTION_LIMIT);
}
