/**
 * Kalorienbudget und Fortschritt (Ernährung 2.0). Reine Funktionen, eine Quelle für Übersicht,
 * Mahlzeiten und Tagesanalyse.
 *
 * Regeln:
 * - Ohne Ziel (null) oder mit Ziel ≤ 0 gibt es keinen Fortschritt (null), nie einen vollen Balken.
 * - Verbrannte Kalorien erhöhen das Budget nur, wenn die Person das ausdrücklich eingeschaltet hat.
 *   Sie werden immer getrennt angezeigt.
 * - Fehlende Werte (null) bleiben null.
 */
import type { MealSlot } from "./diary";

export interface CalorieBudget {
  /** Tagesziel ohne verbrannte Kalorien. */
  goal: number | null;
  /** Verfügbares Budget (Ziel + verbrannt, wenn eingeschaltet). */
  budget: number | null;
  eaten: number;
  burned: number;
  /** Mit eingerechnete verbrannte Kalorien (0, wenn ausgeschaltet). */
  burnedAdded: number;
  /** Verbleibend; negativ = über dem Budget. null ohne Ziel. */
  remaining: number | null;
  /** Anteil 0–1 (gekappt) oder null ohne Ziel. */
  ratio: number | null;
  over: boolean;
}

export function calorieBudget(input: { goal: number | null | undefined; eaten: number; burned: number; addBurned: boolean }): CalorieBudget {
  const goal = input.goal && input.goal > 0 ? input.goal : null;
  const burned = Math.max(0, Math.round(input.burned));
  const eaten = Math.max(0, Math.round(input.eaten));
  const burnedAdded = goal !== null && input.addBurned ? burned : 0;
  const budget = goal === null ? null : goal + burnedAdded;
  const remaining = budget === null ? null : budget - eaten;
  return { goal, budget, eaten, burned, burnedAdded, remaining, ratio: progressRatio(eaten, budget), over: remaining !== null && remaining < 0 };
}

/** Fortschritt 0–1 oder null, wenn kein (positives) Ziel gesetzt ist. */
export function progressRatio(value: number | null | undefined, target: number | null | undefined): number | null {
  if (target === null || target === undefined || !Number.isFinite(target) || target <= 0) return null;
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(1, value / target);
}

export type MealKcalTargets = Partial<Record<MealSlot, number>>;

export interface MacroTarget {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/**
 * Ziel einer Mahlzeit: Kalorien wie festgelegt, Makros anteilig zum Tagesziel
 * (Kalorien der Mahlzeit / Kalorien des Tages). Ohne festgelegtes Mahlzeitenziel: null.
 */
export function mealTarget(slot: MealSlot, targets: MealKcalTargets | null | undefined, day: MacroTarget | null): MacroTarget | null {
  const kcal = targets?.[slot];
  if (!kcal || kcal <= 0) return null;
  if (!day || day.kcal <= 0) return { kcal, proteinG: 0, carbsG: 0, fatG: 0 };
  const f = kcal / day.kcal;
  return { kcal, proteinG: Math.round(day.proteinG * f), carbsG: Math.round(day.carbsG * f), fatG: Math.round(day.fatG * f) };
}

export const MEAL_TARGET_LIMITS = { min: 50, max: 5000 } as const;

/** Prüft Mahlzeitenziele. Leere Werte (null) entfernen das Ziel. Gibt Fehlermeldung oder null zurück. */
export function validateMealTargets(t: Partial<Record<MealSlot, number | null>>, dayKcal: number | null): string | null {
  let sum = 0;
  for (const v of Object.values(t)) {
    if (v === null || v === undefined) continue;
    if (!Number.isFinite(v) || v < MEAL_TARGET_LIMITS.min || v > MEAL_TARGET_LIMITS.max) return `Mahlzeitenziele zwischen ${MEAL_TARGET_LIMITS.min} und ${MEAL_TARGET_LIMITS.max} kcal.`;
    sum += v;
  }
  if (dayKcal && sum > dayKcal * 1.5) return "Die Mahlzeitenziele liegen zusammen weit über deinem Tagesziel.";
  return null;
}

export function cleanMealTargets(t: Partial<Record<MealSlot, number | null>>): MealKcalTargets | null {
  const out: MealKcalTargets = {};
  for (const [k, v] of Object.entries(t)) if (v !== null && v !== undefined && v > 0) out[k as MealSlot] = Math.round(v);
  return Object.keys(out).length ? out : null;
}
