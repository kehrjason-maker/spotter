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

/**
 * Grobe Plausibilität von Kalorien und Makros (gleiche Regel für Tagebuch und eigene Lebensmittel).
 * Geprüft wird nur, ob die Kalorien deutlich UNTER dem liegen, was Protein und Fett mindestens
 * liefern (4 bzw. 9 kcal/g). Kohlenhydrate zählen nicht, weil Zuckeralkohole wie Erythrit
 * nahezu kalorienfrei sind; mehr Kalorien als die Makros sind möglich (z. B. Alkohol).
 * Fehlende Werte werden nicht geprüft. Toleranz: 20 % plus 10 kcal (Rundung auf Etiketten).
 * Gibt eine Fehlermeldung zurück oder null.
 */
export function energyConflict(v: { kcal: number | null; proteinG: number | null; carbsG?: number | null; fatG: number | null }): string | null {
  if (v.kcal === null || (v.proteinG === null && v.fatG === null)) return null;
  const minimum = 4 * (v.proteinG ?? 0) + 9 * (v.fatG ?? 0);
  if (v.kcal >= minimum * 0.8 - 10) return null;
  return `${formatKcal(v.kcal)} kcal passen nicht zu den Makros: Protein und Fett allein ergeben schon etwa ${formatKcal(minimum)} kcal. Bitte prüfe die Werte oder lass die Kalorien leer.`;
}

const formatKcal = (n: number) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(Math.round(n));
