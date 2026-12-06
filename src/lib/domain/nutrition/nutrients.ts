/**
 * Zentrale Nährwertberechnung.
 *
 * Regel: Fehlende Werte (null) werden NIE als 0 interpretiert. Summen enthalten
 * nur bekannte Werte und weisen aus, wie viele Einträge unvollständig sind.
 */

export const NUTRIENT_KEYS = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "sugarG", "saturatedFatG", "saltG"] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export type NutrientValues = Record<NutrientKey, number | null>;

export function emptyNutrients(): NutrientValues {
  return Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, null])) as NutrientValues;
}

/** Nährwerte für eine Menge in Gramm/Milliliter, ausgehend von Werten pro 100 g/ml. */
export function nutrientsForAmount(per100: Partial<NutrientValues>, amount: number): NutrientValues {
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Ungültige Menge");
  const out = emptyNutrients();
  for (const k of NUTRIENT_KEYS) {
    const v = per100[k];
    out[k] = v === null || v === undefined ? null : round(v * (amount / 100), k);
  }
  return out;
}

export interface PortionUnit {
  /** z. B. "g", "ml", "Stück", "Scheibe", "EL", "Portion", "Packung" */
  unit: string;
  /** Gramm bzw. Milliliter pro Einheit. */
  gramsPerUnit: number;
  /** Ist die Größe eine Schätzung (z. B. "mittelgroßer Apfel")? */
  estimated: boolean;
}

export function amountInGrams(quantity: number, portion: PortionUnit): number {
  if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Ungültige Anzahl");
  return Math.round(quantity * portion.gramsPerUnit * 10) / 10;
}

export interface NutrientTotals {
  totals: Record<NutrientKey, number>;
  /** Anzahl Einträge, bei denen der Wert fehlt. */
  missing: Record<NutrientKey, number>;
  entries: number;
}

export function sumNutrients(items: NutrientValues[]): NutrientTotals {
  const totals = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  const missing = Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, 0])) as Record<NutrientKey, number>;
  for (const it of items) {
    for (const k of NUTRIENT_KEYS) {
      const v = it[k];
      if (v === null) missing[k]++;
      else totals[k] = round(totals[k] + v, k);
    }
  }
  return { totals, missing, entries: items.length };
}

export function isComplete(t: NutrientTotals, key: NutrientKey): boolean {
  return t.missing[key] === 0;
}

/** Plausibilitätsprüfung: deklarierte kcal vs. aus Makros berechnete kcal. */
export function energyFromMacros(v: Pick<NutrientValues, "proteinG" | "carbsG" | "fatG">): number | null {
  if (v.proteinG === null || v.carbsG === null || v.fatG === null) return null;
  return Math.round(v.proteinG * 4 + v.carbsG * 4 + v.fatG * 9);
}

export function isEnergyPlausible(per100: NutrientValues, tolerance = 0.2): boolean | null {
  const calc = energyFromMacros(per100);
  if (calc === null || per100.kcal === null) return null;
  if (per100.kcal === 0 && calc === 0) return true;
  // Ballaststoffe und Polyole erklären Abweichungen, daher großzügige Toleranz + 15 kcal absolut.
  return Math.abs(per100.kcal - calc) <= Math.max(15, per100.kcal * tolerance);
}

function round(v: number, k: NutrientKey): number {
  const digits = k === "kcal" ? 0 : k === "saltG" ? 2 : 1;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
