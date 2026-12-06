/**
 * Gespeicherte Mahlzeiten und Rezepte.
 *
 * Bestandteile sind Snapshots (Name, Menge, Nährwerte) wie Tagebucheinträge: Spätere Änderungen
 * an Lebensmitteln ändern weder die gespeicherte Mahlzeit noch frühere Tagebucheinträge.
 * Fehlende Nährwerte bleiben null; eine Rezeptsumme ist nur bekannt, wenn alle Zutaten den Wert haben.
 */
import { ENTRY_LIMITS, type DiaryEntry, type EntryNutrients, type MealSlot } from "./diary";

export interface CollectionItem {
  foodId: string | null;
  name: string;
  amountG: number | null;
  quantity: number | null;
  portionLabel: string | null;
  nutrients: EntryNutrients;
}

export interface SavedMeal {
  id: string;
  name: string;
  slot: MealSlot | null;
  items: CollectionItem[];
}

export interface Recipe {
  id: string;
  name: string;
  servings: number;
  instructions: string | null;
  items: CollectionItem[];
}

export const COLLECTION_LIMITS = { maxItems: 40, maxName: 80, maxServings: 50 } as const;

const NUTRIENTS: (keyof EntryNutrients)[] = ["kcal", "proteinG", "carbsG", "fatG", "fiberG"];

export function itemFromEntry(e: DiaryEntry): CollectionItem {
  return { foodId: e.foodId, name: e.name, amountG: e.amountG, quantity: e.quantity, portionLabel: e.portionLabel, nutrients: { ...e.nutrients } };
}

/** Prüft Name und Bestandteile; gibt eine deutsche Fehlermeldung oder null zurück. */
export function validateCollection(name: string, items: CollectionItem[], servings?: number): string | null {
  const n = name.trim();
  if (!n) return "Bitte einen Namen angeben.";
  if (n.length > COLLECTION_LIMITS.maxName) return `Der Name darf höchstens ${COLLECTION_LIMITS.maxName} Zeichen haben.`;
  if (!items.length) return "Mindestens ein Bestandteil ist nötig.";
  if (items.length > COLLECTION_LIMITS.maxItems) return `Höchstens ${COLLECTION_LIMITS.maxItems} Bestandteile.`;
  if (servings !== undefined && (!Number.isFinite(servings) || servings <= 0 || servings > COLLECTION_LIMITS.maxServings))
    return `Portionen: mehr als 0 und höchstens ${COLLECTION_LIMITS.maxServings}.`;
  return null;
}

/** Gespeicherte Mahlzeit eintragen: jeder Bestandteil wird ein eigener Eintrag (einzeln änderbar). */
export function entriesFromMeal(meal: Pick<SavedMeal, "items">, meta: { date: string; slot: MealSlot; label?: string | null; now: string; id: () => string }): DiaryEntry[] {
  return meal.items.map((i) => ({
    id: meta.id(),
    date: meta.date,
    slot: meta.slot,
    label: meta.slot === "custom" ? (meta.label ?? null) : null,
    foodId: i.foodId,
    name: i.name,
    amountG: i.amountG,
    quantity: i.quantity,
    portionLabel: i.portionLabel,
    nutrients: { ...i.nutrients },
    updatedAt: meta.now,
    deletedAt: null,
  }));
}

export interface CollectionTotals {
  nutrients: EntryNutrients;
  /** Gesamtgewicht, wenn alle Bestandteile eine Menge haben, sonst null. */
  amountG: number | null;
  /** Anzahl Bestandteile ohne Kalorienangabe. */
  missingKcal: number;
}

/** Summe aller Bestandteile. Ein Nährwert ist nur bekannt, wenn ihn jeder Bestandteil hat. */
export function collectionTotals(items: CollectionItem[]): CollectionTotals {
  const nutrients = {} as EntryNutrients;
  for (const k of NUTRIENTS) {
    nutrients[k] = items.length && items.every((i) => i.nutrients[k] !== null) ? round(items.reduce((s, i) => s + (i.nutrients[k] as number), 0), k === "kcal" ? 0 : 1) : null;
  }
  const amountG = items.length && items.every((i) => i.amountG !== null) ? round(items.reduce((s, i) => s + (i.amountG as number), 0), 1) : null;
  return { nutrients, amountG, missingKcal: items.filter((i) => i.nutrients.kcal === null).length };
}

/** Rezept-Portionen als ein Tagebucheintrag (Snapshot der aktuellen Rezeptwerte). */
export function recipeEntry(
  recipe: Recipe,
  portions: number,
  meta: { id: string; date: string; slot: MealSlot; label?: string | null; now: string },
): DiaryEntry {
  if (!Number.isFinite(portions) || portions <= 0 || portions > ENTRY_LIMITS.maxQuantity) throw new Error("Bitte eine Portionenzahl größer als 0 eingeben.");
  const t = collectionTotals(recipe.items);
  const f = portions / recipe.servings;
  const scale = (v: number | null, d: number) => (v === null ? null : round(v * f, d));
  const amountG = scale(t.amountG, 1);
  if (amountG !== null && amountG > ENTRY_LIMITS.maxAmountG) throw new Error(`Höchstens ${ENTRY_LIMITS.maxAmountG} g je Eintrag.`);
  return {
    id: meta.id,
    date: meta.date,
    slot: meta.slot,
    label: meta.slot === "custom" ? (meta.label ?? null) : null,
    foodId: null,
    name: recipe.name,
    amountG,
    quantity: round(portions, 2),
    portionLabel: "Portion",
    nutrients: {
      kcal: scale(t.nutrients.kcal, 0),
      proteinG: scale(t.nutrients.proteinG, 1),
      carbsG: scale(t.nutrients.carbsG, 1),
      fatG: scale(t.nutrients.fatG, 1),
      fiberG: scale(t.nutrients.fiberG, 1),
    },
    updatedAt: meta.now,
    deletedAt: null,
  };
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;
