/**
 * Ernährungstagebuch als reines Datenmodell.
 *
 * - Jeder Eintrag speichert einen Snapshot von Name und Nährwerten zum Zeitpunkt des Eintragens,
 *   damit spätere Änderungen an Lebensmitteln die Vergangenheit nicht verändern.
 * - Fehlende Werte bleiben null und werden in Summen als „fehlend" ausgewiesen (nie als 0).
 * - IDs werden clientseitig erzeugt: Übertragung ist idempotent, Offline-Erfassung möglich.
 */
import { amountInGrams, energyConflict, nutrientsForAmount, sumNutrients, type NutrientTotals, type NutrientValues } from "./nutrients";

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack", "custom"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
export const MEAL_LABELS_DE: Record<MealSlot, string> = {
  breakfast: "Frühstück",
  lunch: "Mittagessen",
  dinner: "Abendessen",
  snack: "Snacks",
  custom: "Weitere",
};

/** Nährwerte, die im Tagebuch gespeichert werden (Spalten von food_logs). */
export type EntryNutrients = Pick<NutrientValues, "kcal" | "proteinG" | "carbsG" | "fatG" | "fiberG">;

export type FoodQuality = "verified" | "unverified" | "incomplete" | "user";

export interface FoodPortion {
  label: string;
  /** Gramm bzw. Milliliter je Einheit. */
  grams: number;
  /** Größe ist geschätzt (z. B. „1 mittelgroßer Apfel"). */
  estimated: boolean;
}

/** Ein Lebensmittel mit Nährwerten je 100 g bzw. 100 ml. */
export interface FoodItem {
  /** null, wenn (noch) nicht gespeichert, z. B. Treffer einer Online-Suche ohne Zwischenspeicher. */
  id: string | null;
  name: string;
  brand: string | null;
  barcode: string | null;
  basis: "100g" | "100ml";
  per100: NutrientValues;
  portions: FoodPortion[];
  source: "open_food_facts" | "user" | "spotter_curated";
  quality: FoodQuality;
}

export interface DiaryEntry {
  id: string;
  date: string;
  slot: MealSlot;
  /** Name einer eigenen Mahlzeit bei slot = "custom". */
  label: string | null;
  foodId: string | null;
  name: string;
  /** Menge in g bzw. ml (null bei manueller Eingabe ohne Menge). */
  amountG: number | null;
  quantity: number | null;
  portionLabel: string | null;
  nutrients: EntryNutrients;
  updatedAt: string;
  deletedAt: string | null;
}

export const ENTRY_LIMITS = { maxAmountG: 5000, maxQuantity: 100, maxKcal: 10000, maxMacroG: 1000 } as const;

const pick = (v: NutrientValues): EntryNutrients => ({ kcal: v.kcal, proteinG: v.proteinG, carbsG: v.carbsG, fatG: v.fatG, fiberG: v.fiberG });

export function unitOf(food: Pick<FoodItem, "basis">): "g" | "ml" {
  return food.basis === "100ml" ? "ml" : "g";
}

/**
 * Eintrag aus einem Lebensmittel. `portion` null = Menge direkt in g/ml.
 * Der Name enthält die Marke, damit der Snapshot ohne Lebensmittel verständlich bleibt.
 */
export function entryFromFood(
  food: FoodItem,
  input: { quantity: number; portion: FoodPortion | null },
  meta: { id: string; date: string; slot: MealSlot; label?: string | null; now: string },
): DiaryEntry {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) throw new Error("Menge muss größer als 0 sein.");
  const amount = input.portion ? amountInGrams(input.quantity, { unit: input.portion.label, gramsPerUnit: input.portion.grams, estimated: input.portion.estimated }) : round1(input.quantity);
  if (amount > ENTRY_LIMITS.maxAmountG) throw new Error(`Höchstens ${ENTRY_LIMITS.maxAmountG} ${unitOf(food)} je Eintrag.`);
  return {
    id: meta.id,
    date: meta.date,
    slot: meta.slot,
    label: meta.slot === "custom" ? (meta.label ?? null) : null,
    foodId: food.id,
    name: food.brand ? `${food.name} (${food.brand})` : food.name,
    amountG: amount,
    quantity: input.portion ? input.quantity : null,
    portionLabel: input.portion ? `${input.portion.label}${input.portion.estimated ? " (geschätzt)" : ""}` : null,
    nutrients: pick(nutrientsForAmount(food.per100, amount)),
    updatedAt: meta.now,
    deletedAt: null,
  };
}

/** Manueller Eintrag (z. B. Restaurant): nur bekannte Werte, Rest bleibt leer. */
export function manualEntry(
  input: { name: string; kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null; amountG?: number | null },
  meta: { id: string; date: string; slot: MealSlot; label?: string | null; now: string },
): DiaryEntry {
  const name = input.name.trim();
  if (!name) throw new Error("Bitte einen Namen angeben.");
  if (input.kcal === null && input.proteinG === null && input.carbsG === null && input.fatG === null) throw new Error("Bitte mindestens Kalorien oder einen Makronährstoff angeben.");
  const conflict = energyConflict(input);
  if (conflict) throw new Error(conflict);
  return {
    id: meta.id,
    date: meta.date,
    slot: meta.slot,
    label: meta.slot === "custom" ? (meta.label ?? null) : null,
    foodId: null,
    name: name.slice(0, 160),
    amountG: input.amountG ?? null,
    quantity: null,
    portionLabel: null,
    nutrients: { kcal: input.kcal, proteinG: input.proteinG, carbsG: input.carbsG, fatG: input.fatG, fiberG: null },
    updatedAt: meta.now,
    deletedAt: null,
  };
}

/**
 * Manuellen Eintrag (ohne Lebensmittel) nachträglich ändern: Name und Werte ersetzen,
 * gleiche Prüfung wie beim Anlegen. ID, Datum und Mahlzeit bleiben.
 */
export function editManualEntry(
  e: DiaryEntry,
  input: { name: string; kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null },
  now: string,
): DiaryEntry {
  if (e.foodId !== null) throw new Error("Nur manuelle Einträge lassen sich so ändern.");
  const fresh = manualEntry({ ...input, amountG: e.amountG }, { id: e.id, date: e.date, slot: e.slot, label: e.label, now });
  return { ...fresh, nutrients: { ...fresh.nutrients, fiberG: e.nutrients.fiberG } };
}

/** Menge eines Eintrags ändern: Nährwerte werden proportional zum Snapshot umgerechnet. */
export function rescaleEntry(e: DiaryEntry, amountG: number, now: string, portion?: { quantity: number; label: string } | null): DiaryEntry {
  if (!e.amountG || e.amountG <= 0) throw new Error("Dieser Eintrag hat keine Mengenangabe.");
  if (!Number.isFinite(amountG) || amountG <= 0 || amountG > ENTRY_LIMITS.maxAmountG) throw new Error("Ungültige Menge.");
  const f = amountG / e.amountG;
  const scale = (v: number | null, digits: number) => (v === null ? null : Math.round(v * f * 10 ** digits) / 10 ** digits);
  return {
    ...e,
    amountG: round1(amountG),
    quantity: portion ? portion.quantity : null,
    portionLabel: portion ? portion.label : null,
    nutrients: {
      kcal: scale(e.nutrients.kcal, 0),
      proteinG: scale(e.nutrients.proteinG, 1),
      carbsG: scale(e.nutrients.carbsG, 1),
      fatG: scale(e.nutrients.fatG, 1),
      fiberG: scale(e.nutrients.fiberG, 1),
    },
    updatedAt: now,
  };
}

export function moveEntry(e: DiaryEntry, slot: MealSlot, now: string, date?: string): DiaryEntry {
  return { ...e, slot, label: slot === "custom" ? e.label : null, date: date ?? e.date, updatedAt: now };
}

export function deleteEntry(e: DiaryEntry, now: string): DiaryEntry {
  return { ...e, deletedAt: now, updatedAt: now };
}

/** Kopiert Einträge (z. B. Frühstück von gestern) mit neuen IDs auf einen Tag und in eine Mahlzeit. */
export function copyEntries(entries: DiaryEntry[], to: { date: string; slot?: MealSlot }, id: () => string, now: string): DiaryEntry[] {
  return entries.filter((e) => !e.deletedAt).map((e) => ({ ...e, id: id(), date: to.date, slot: to.slot ?? e.slot, updatedAt: now, deletedAt: null }));
}

const toValues = (n: EntryNutrients): NutrientValues => ({ ...n, sugarG: null, saturatedFatG: null, saltG: null });

export interface DaySummary {
  totals: NutrientTotals;
  meals: { slot: MealSlot; label: string; entries: DiaryEntry[]; totals: NutrientTotals }[];
}

/** Tagessummen und Mahlzeiten (gelöschte Einträge zählen nicht). Leere Standardmahlzeiten bleiben sichtbar. */
export function summarizeDay(entries: DiaryEntry[]): DaySummary {
  const live = entries.filter((e) => !e.deletedAt);
  const meals: DaySummary["meals"] = [];
  for (const slot of MEAL_SLOTS) {
    if (slot === "custom") {
      const labels = [...new Set(live.filter((e) => e.slot === "custom").map((e) => e.label ?? MEAL_LABELS_DE.custom))];
      for (const label of labels) {
        const list = live.filter((e) => e.slot === "custom" && (e.label ?? MEAL_LABELS_DE.custom) === label);
        meals.push({ slot, label, entries: list, totals: sumNutrients(list.map((e) => toValues(e.nutrients))) });
      }
      continue;
    }
    const list = live.filter((e) => e.slot === slot);
    meals.push({ slot, label: MEAL_LABELS_DE[slot], entries: list, totals: sumNutrients(list.map((e) => toValues(e.nutrients))) });
  }
  return { totals: sumNutrients(live.map((e) => toValues(e.nutrients))), meals };
}

/** Mahlzeit passend zur Uhrzeit vorschlagen (nur Vorauswahl, jederzeit änderbar). */
export function suggestSlot(hour: number): MealSlot {
  if (hour < 10) return "breakfast";
  if (hour < 14) return "lunch";
  if (hour < 17) return "snack";
  if (hour < 22) return "dinner";
  return "snack";
}

/** Führt Serverstand und lokale, noch nicht übertragene Einträge zusammen (neuerer Stand gewinnt). */
export function mergeEntries(server: DiaryEntry[], local: DiaryEntry[]): DiaryEntry[] {
  const map = new Map(server.map((e) => [e.id, e]));
  for (const l of local) {
    const s = map.get(l.id);
    if (!s || Date.parse(l.updatedAt) >= Date.parse(s.updatedAt)) map.set(l.id, l);
  }
  return [...map.values()];
}

const round1 = (v: number) => Math.round(v * 10) / 10;
