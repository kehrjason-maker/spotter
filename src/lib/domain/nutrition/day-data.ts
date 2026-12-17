/** Gemeinsame Datenform eines Ernährungstags (Übersicht, Mahlzeit, Tagesanalyse). Nur Typen. */
import type { ActivityLog } from "./activity";
import type { MealKcalTargets } from "./budget";
import type { DiaryEntry } from "./diary";
import type { WaterLog } from "./water";

export interface NutritionSettings {
  addBurnedKcal: boolean;
  waterGoalMl: number | null;
  glassMl: number;
  stepGoal: number | null;
  mealKcalTargets: MealKcalTargets | null;
}

export const DEFAULT_NUTRITION_SETTINGS: NutritionSettings = { addBurnedKcal: false, waterGoalMl: null, glassMl: 250, stepGoal: null, mealKcalTargets: null };

export interface DayTargetData {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number | null;
  /** Orientierung aus der Zielberechnung (nicht persönlich festgelegt). */
  waterMl: number | null;
}

export interface DayNote {
  date: string;
  body: string | null;
  wellbeing: number | null;
  hunger: number | null;
  energy: number | null;
  digestion: number | null;
}

export interface NutritionDayData {
  date: string;
  today: string;
  entries: DiaryEntry[];
  target: DayTargetData | null;
  settings: NutritionSettings;
  water: WaterLog[];
  activities: ActivityLog[];
  note: DayNote | null;
  weight: { kg: number; date: string } | null;
  targetWeightKg: number | null;
}
