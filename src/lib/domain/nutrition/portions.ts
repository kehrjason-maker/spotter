/**
 * Eigene Portionen und Vorauswahl der Menge.
 *
 * - `foodKey` ordnet eine eigene Portion einem Lebensmittel zu, auch wenn es (noch) keine Zeile in
 *   der Datenbank hat (Open-Food-Facts-Treffer, lokale Grunddaten).
 * - `lastUsedAmount` schlägt die zuletzt verwendete Menge vor („wie letztes Mal“), statt immer 100 g.
 */
import type { DiaryEntry, FoodItem, FoodPortion } from "./diary";

export const PORTION_LIMITS = { maxLabel: 40, maxGrams: 5000, maxPerFood: 10 } as const;

export function foodKey(food: Pick<FoodItem, "id" | "barcode" | "name" | "brand">): string {
  if (food.id) return `food:${food.id}`;
  if (food.barcode) return `ean:${food.barcode}`;
  const name = [food.name, food.brand].filter(Boolean).join("|").trim().toLowerCase().replace(/\s+/g, " ");
  return `basic:${name}`.slice(0, 140);
}

export interface UserPortion extends FoodPortion {
  id: string;
  foodKey: string;
}

/** Portionen des Lebensmittels plus eigene Portionen; gleiche Bezeichnung: eigene gewinnt. */
export function mergePortions(food: FoodItem, own: UserPortion[]): (FoodPortion & { ownId?: string })[] {
  const key = foodKey(food);
  const mine = own.filter((p) => p.foodKey === key).map((p) => ({ label: p.label, grams: p.grams, estimated: false, ownId: p.id }));
  const labels = new Set(mine.map((p) => p.label.toLowerCase()));
  return [...mine, ...food.portions.filter((p) => !labels.has(p.label.toLowerCase()))];
}

/** Bezeichnung und Gramm einer neuen eigenen Portion prüfen. Gibt eine Fehlermeldung oder null zurück. */
export function validatePortion(label: string, grams: number | null | undefined): string | null {
  const l = label.trim();
  if (!l) return "Bitte eine Bezeichnung angeben, z. B. „1 Scoop“.";
  if (l.length > PORTION_LIMITS.maxLabel) return `Höchstens ${PORTION_LIMITS.maxLabel} Zeichen.`;
  if (grams === null || grams === undefined || !Number.isFinite(grams) || grams <= 0) return "Bitte die Menge in Gramm angeben.";
  if (grams > PORTION_LIMITS.maxGrams) return `Höchstens ${PORTION_LIMITS.maxGrams} g je Portion.`;
  return null;
}

/**
 * Zuletzt eingetragene Menge dieses Lebensmittels (neuester Eintrag zuerst erwartet).
 * Liefert den Index der Portion (−1 = Gramm) und die Menge, oder null ohne passenden Eintrag.
 */
export function lastUsedAmount(
  food: Pick<FoodItem, "id" | "name" | "brand">,
  portions: Pick<FoodPortion, "label">[],
  recent: Pick<DiaryEntry, "foodId" | "name" | "quantity" | "portionLabel" | "amountG" | "deletedAt">[],
): { portionIdx: number; quantity: number } | null {
  const fullName = food.brand ? `${food.name} (${food.brand})` : food.name;
  const hit = recent.find((e) => !e.deletedAt && (food.id ? e.foodId === food.id : e.foodId === null && (e.name === food.name || e.name === fullName)));
  if (!hit) return null;
  if (hit.portionLabel && hit.quantity) {
    const label = hit.portionLabel.replace(/ \(geschätzt\)$/, "");
    const idx = portions.findIndex((p) => p.label === label);
    if (idx >= 0) return { portionIdx: idx, quantity: hit.quantity };
  }
  if (!hit.portionLabel && hit.amountG && hit.amountG > 0) return { portionIdx: -1, quantity: hit.amountG };
  return null;
}
