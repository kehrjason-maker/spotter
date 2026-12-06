/**
 * Manuell festgelegtes Kalorien- und Makroziel mit Sicherheitsgrenzen.
 * Harte Grenzen blockieren, fachliche Bedenken werden als Hinweis angezeigt.
 */
export const MANUAL_TARGET_LIMITS = { minKcal: 1200, maxKcal: 6000, minFatPerKg: 0.6, maxProteinPerKg: 3.5 } as const;

export interface ManualTargetInput {
  kcal: number;
  proteinG: number;
  fatG: number;
}

export interface ManualTargetResult {
  ok: boolean;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  errors: string[];
  warnings: string[];
}

/** Kohlenhydrate ergeben sich aus den restlichen Kalorien (Protein 4, Fett 9, Kohlenhydrate 4 kcal/g). */
export function manualTarget(input: ManualTargetInput, ctx: { weightKg: number | null; bmr: number | null }): ManualTargetResult {
  const kcal = Math.round(input.kcal);
  const proteinG = Math.round(input.proteinG);
  const fatG = Math.round(input.fatG);
  const carbsG = Math.round((kcal - proteinG * 4 - fatG * 9) / 4);
  const errors: string[] = [];
  const warnings: string[] = [];
  const L = MANUAL_TARGET_LIMITS;
  if (!Number.isFinite(kcal) || kcal < L.minKcal) errors.push(`Spotter unterstützt kein Ziel unter ${L.minKcal} kcal pro Tag. Sehr niedrige Zufuhr bitte nur mit ärztlicher Begleitung.`);
  if (kcal > L.maxKcal) errors.push(`Mehr als ${L.maxKcal} kcal pro Tag sind als Ziel nicht vorgesehen.`);
  if (proteinG < 0 || fatG < 0) errors.push("Werte dürfen nicht negativ sein.");
  if (carbsG < 0) errors.push("Protein und Fett ergeben zusammen mehr Kalorien als das Ziel. Bitte Werte senken oder Kalorien erhöhen.");
  if (ctx.weightKg) {
    if (fatG < ctx.weightKg * L.minFatPerKg) errors.push(`Fett sollte mindestens ${Math.ceil(ctx.weightKg * L.minFatPerKg)} g pro Tag betragen (0,6 g je kg Körpergewicht).`);
    if (proteinG > ctx.weightKg * L.maxProteinPerKg) warnings.push("Mehr als 3,5 g Protein je kg Körpergewicht bringt keinen zusätzlichen Nutzen.");
    if (proteinG < ctx.weightKg * 0.8) warnings.push("Weniger als 0,8 g Protein je kg Körpergewicht liegt unter der allgemeinen Empfehlung.");
  }
  if (ctx.bmr && kcal < ctx.bmr) warnings.push(`Das Ziel liegt unter deinem geschätzten Grundumsatz (${Math.round(ctx.bmr)} kcal).`);
  return { ok: errors.length === 0, kcal, proteinG, fatG, carbsG: Math.max(0, carbsG), errors, warnings };
}
