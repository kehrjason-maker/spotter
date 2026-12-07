/**
 * Nutrition Engine: Energiebedarf und Kalorienziel.
 *
 * Quellen und Grenzen siehe docs/knowledge/nutrition.md.
 * Alle Werte sind Schätzungen. Die adaptive Anpassung (adaptive.ts)
 * ersetzt die Formel, sobald genug echte Nutzerdaten vorliegen.
 */

import type { Goal } from "../training/types";

export const NUTRITION_ENGINE_VERSION = "1.0.0";

/** Energiegehalt pro kg Körpergewichtsänderung (Näherung, v. a. für Fettmasse). */
export const KCAL_PER_KG = 7700;

export type Sex = "male" | "female";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";

export const ACTIVITY_LABELS_DE: Record<ActivityLevel, string> = {
  sedentary: "Überwiegend sitzend",
  light: "Leicht aktiv (z. B. Bürojob mit Wegen)",
  moderate: "Mäßig aktiv (viel auf den Beinen)",
  active: "Aktiv (körperliche Arbeit)",
  very_active: "Sehr aktiv (schwere körperliche Arbeit)",
};

/** Alltagsaktivität OHNE geplantes Training (verhindert Doppelzählung). */
const DAILY_LIFE_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.25,
  light: 1.4,
  moderate: 1.55,
  active: 1.7,
  very_active: 1.85,
};

export type RatePreference = "slow" | "moderate" | "fast";

/** Gewünschte Gewichtsänderung in % des Körpergewichts pro Woche. */
const RATE_PCT_PER_WEEK: Record<"loss" | "gain", Record<RatePreference, number>> = {
  loss: { slow: 0.25, moderate: 0.5, fast: 0.75 },
  gain: { slow: 0.1, moderate: 0.2, fast: 0.35 },
};

/** Maximales Defizit relativ zum Gesamtbedarf. */
export const MAX_DEFICIT_SHARE = 0.25;

export interface EnergyProfile {
  sex: Sex | null;
  ageYears: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number | null;
  activityLevel: ActivityLevel;
  avgDailySteps?: number | null;
  trainingDaysPerWeek: number;
  sessionMinutes: number;
}

export interface EnergyEstimate {
  bmr: number;
  bmrMethod: "mifflin_st_jeor" | "katch_mcardle";
  dailyLifeFactor: number;
  dailyLifeSource: "steps" | "self_report";
  trainingKcalPerDay: number;
  tdee: number;
}

export function mifflinStJeor(p: Pick<EnergyProfile, "sex" | "ageYears" | "heightCm" | "weightKg">): number {
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.ageYears;
  // Ohne Angabe des Geschlechts: Mittelwert der beiden Konstanten (+5 / −161).
  const sexConst = p.sex === "male" ? 5 : p.sex === "female" ? -161 : -78;
  return base + sexConst;
}

export function katchMcArdle(weightKg: number, bodyFatPct: number): number {
  const lbm = weightKg * (1 - bodyFatPct / 100);
  return 370 + 21.6 * lbm;
}

export function dailyLifeFactorFromSteps(steps: number): number {
  if (steps < 5000) return 1.25;
  if (steps < 7500) return 1.4;
  if (steps < 10000) return 1.5;
  if (steps < 12500) return 1.6;
  return 1.7;
}

/**
 * Trainingsenergie: Krafttraining mit ca. 5 MET (Ainsworth et al., Compendium of
 * Physical Activities), Netto = (MET − 1) × kg × Stunden, auf den Tag verteilt.
 */
export function trainingKcalPerDay(weightKg: number, daysPerWeek: number, sessionMinutes: number): number {
  const NET_MET = 4;
  const weekly = NET_MET * weightKg * (sessionMinutes / 60) * daysPerWeek;
  return weekly / 7;
}

export function estimateEnergy(p: EnergyProfile): EnergyEstimate {
  const useKatch = p.bodyFatPct !== null && p.bodyFatPct !== undefined && p.bodyFatPct > 3 && p.bodyFatPct < 60;
  const bmr = useKatch ? katchMcArdle(p.weightKg, p.bodyFatPct as number) : mifflinStJeor(p);
  const useSteps = p.avgDailySteps !== null && p.avgDailySteps !== undefined && p.avgDailySteps > 0;
  const factor = useSteps ? dailyLifeFactorFromSteps(p.avgDailySteps as number) : DAILY_LIFE_FACTOR[p.activityLevel];
  const training = trainingKcalPerDay(p.weightKg, p.trainingDaysPerWeek, p.sessionMinutes);
  return {
    bmr: Math.round(bmr),
    bmrMethod: useKatch ? "katch_mcardle" : "mifflin_st_jeor",
    dailyLifeFactor: factor,
    dailyLifeSource: useSteps ? "steps" : "self_report",
    trainingKcalPerDay: Math.round(training),
    tdee: roundTo(bmr * factor + training, 10),
  };
}

export interface CalorieTargetInput {
  tdee: number;
  bmr: number;
  weightKg: number;
  ageYears: number;
  goal: Goal;
  secondaryGoal?: Goal | null;
  rate: RatePreference;
}

export interface CalorieTarget {
  kcal: number;
  /** Geplante Gewichtsänderung kg/Woche (negativ = Abnahme). */
  plannedWeeklyChangeKg: number;
  dailyAdjustment: number;
  /** Wurde das Ziel aus Sicherheitsgründen begrenzt? */
  limited: boolean;
  notes: string[];
}

export function goalDirection(goal: Goal, secondary?: Goal | null): "loss" | "gain" | "maintain" | "recomp" {
  if (goal === "fat_loss") return "loss";
  if (goal === "muscle_gain") return "gain";
  if (goal === "recomposition") return "recomp";
  if (goal === "strength" && secondary === "muscle_gain") return "gain";
  if (goal === "strength" && secondary === "fat_loss") return "loss";
  return "maintain";
}

export function calorieTarget(input: CalorieTargetInput): CalorieTarget {
  const notes: string[] = [];
  let direction = goalDirection(input.goal, input.secondaryGoal);
  if (input.ageYears < 18 && (direction === "loss" || direction === "recomp")) {
    direction = "maintain";
    notes.push("Für Personen unter 18 Jahren plant Spotter kein Kaloriendefizit.");
  }

  let weekly = 0;
  if (direction === "loss") weekly = -(RATE_PCT_PER_WEEK.loss[input.rate] / 100) * input.weightKg;
  if (direction === "gain") weekly = (RATE_PCT_PER_WEEK.gain[input.rate] / 100) * input.weightKg;
  if (direction === "recomp") weekly = -(0.1 / 100) * input.weightKg;

  let adjustment = (weekly * KCAL_PER_KG) / 7;
  let limited = false;
  const maxDeficit = -input.tdee * MAX_DEFICIT_SHARE;
  if (adjustment < maxDeficit) {
    adjustment = maxDeficit;
    limited = true;
    notes.push("Das Defizit wurde auf 25 % des geschätzten Bedarfs begrenzt.");
  }
  let kcal = input.tdee + adjustment;
  if (kcal < input.bmr) {
    kcal = input.bmr;
    limited = true;
    notes.push("Das Ziel liegt nicht unter deinem geschätzten Grundumsatz.");
  }
  kcal = roundTo(kcal, 10);
  const realAdj = kcal - input.tdee;
  return {
    kcal,
    plannedWeeklyChangeKg: round2((realAdj * 7) / KCAL_PER_KG),
    dailyAdjustment: Math.round(realAdj),
    limited,
    notes,
  };
}

export function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
