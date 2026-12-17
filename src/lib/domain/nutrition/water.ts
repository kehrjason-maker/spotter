/**
 * Wassertracker (Ernährung 2.0). Gezählt wird nur ausdrücklich eingetragenes Wasser.
 * Wasser aus Lebensmitteln wird nicht geschätzt (keine verlässlichen Daten im Tagebuch) und
 * deshalb auch nicht dazugezählt – keine Doppelzählung.
 */
export const WATER_LIMITS = { minEntry: 10, maxEntry: 5000, minGoal: 250, maxGoal: 10000, minGlass: 50, maxGlass: 2000 } as const;

export interface WaterLog {
  id: string;
  date: string;
  amountMl: number;
  createdAt: string;
}

export function validateWaterAmount(ml: number | null | undefined): string | null {
  if (ml === null || ml === undefined || !Number.isFinite(ml)) return "Bitte eine Menge in ml eingeben.";
  if (!Number.isInteger(ml)) return "Bitte ganze Milliliter eingeben.";
  if (ml < WATER_LIMITS.minEntry || ml > WATER_LIMITS.maxEntry) return `Zwischen ${WATER_LIMITS.minEntry} und ${WATER_LIMITS.maxEntry} ml je Eintrag.`;
  return null;
}

export function validateWaterGoal(ml: number | null): string | null {
  if (ml === null) return null;
  if (!Number.isInteger(ml) || ml < WATER_LIMITS.minGoal || ml > WATER_LIMITS.maxGoal) return `Tagesziel zwischen ${WATER_LIMITS.minGoal} und ${WATER_LIMITS.maxGoal} ml.`;
  return null;
}

export function validateGlass(ml: number): string | null {
  if (!Number.isInteger(ml) || ml < WATER_LIMITS.minGlass || ml > WATER_LIMITS.maxGlass) return `Glasgröße zwischen ${WATER_LIMITS.minGlass} und ${WATER_LIMITS.maxGlass} ml.`;
  return null;
}

export function waterTotal(list: Pick<WaterLog, "amountMl">[]): number {
  return list.reduce((s, w) => s + w.amountMl, 0);
}

/** Liter mit einer Nachkommastelle für die Anzeige (Rechnen immer in ml). */
export function litres(ml: number): number {
  return Math.round(ml / 10) / 100;
}
