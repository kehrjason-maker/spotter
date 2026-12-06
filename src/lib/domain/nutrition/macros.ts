import { roundTo } from "./energy";

export interface MacroInput {
  kcal: number;
  weightKg: number;
  heightCm: number;
  /** Defizit geplant? Dann höhere Proteinzufuhr. */
  inDeficit: boolean;
  bodyFatPct?: number | null;
  /** Bevorzugter Fettanteil (0,2–0,4). Standard 0,25. */
  fatShare?: number;
}

export interface MacroTargets {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number;
  waterMl: number;
  /** Bezugsgewicht für Protein (bei hohem BMI angepasst). */
  referenceWeightKg: number;
  proteinPerKg: number;
  notes: string[];
}

const KCAL_PROTEIN = 4;
const KCAL_CARBS = 4;
const KCAL_FAT = 9;
const MIN_FAT_PER_KG = 0.6;

/**
 * Makronährstoffziele.
 * - Protein: 1,8 g/kg (Defizit 2,0 g/kg), innerhalb 1,6–2,2 g/kg (Morton et al. 2018).
 * - Bei BMI > 27 ohne Körperfettangabe: Bezugsgewicht bei BMI 25, um Protein nicht zu überschätzen.
 * - Fett: Standard 25 % der Energie, mindestens 0,6 g/kg.
 * - Kohlenhydrate: Rest.
 * - Ballaststoffe: 14 g pro 1000 kcal, mindestens 25 g (Orientierung, DGE empfiehlt mind. 30 g).
 * - Wasser: ca. 35 ml/kg als Orientierung.
 */
export function macroTargets(input: MacroInput): MacroTargets {
  const notes: string[] = [];
  const bmi = input.weightKg / (input.heightCm / 100) ** 2;
  let ref = input.weightKg;
  if (input.bodyFatPct && input.bodyFatPct > 0) {
    const lbm = input.weightKg * (1 - input.bodyFatPct / 100);
    // Bei bekanntem KFA: Bezug auf fettfreie Masse, umgerechnet auf ~15 % KFA.
    ref = Math.min(input.weightKg, lbm / 0.85);
  } else if (bmi > 27) {
    ref = 25 * (input.heightCm / 100) ** 2;
    notes.push("Protein wird auf ein Referenzgewicht bezogen, da der BMI über 27 liegt.");
  }
  const proteinPerKg = input.inDeficit ? 2.0 : 1.8;
  const proteinG = roundTo(ref * proteinPerKg, 5);

  const share = Math.min(0.4, Math.max(0.2, input.fatShare ?? 0.25));
  let fatG = Math.max((input.kcal * share) / KCAL_FAT, input.weightKg * MIN_FAT_PER_KG);
  fatG = roundTo(fatG, 5);

  let carbsKcal = input.kcal - proteinG * KCAL_PROTEIN - fatG * KCAL_FAT;
  if (carbsKcal < 0) {
    notes.push("Das Kalorienziel ist sehr niedrig: Protein und Mindestfett lassen kaum Raum für Kohlenhydrate.");
    carbsKcal = 0;
  }
  const carbsG = roundTo(carbsKcal / KCAL_CARBS, 5);
  const fiberG = Math.max(25, Math.round((input.kcal / 1000) * 14));
  const waterMl = roundTo(input.weightKg * 35, 250);

  return {
    kcal: input.kcal,
    proteinG,
    fatG,
    carbsG,
    fiberG,
    waterMl,
    referenceWeightKg: Math.round(ref * 10) / 10,
    proteinPerKg,
    notes,
  };
}
