import { GYM_EQUIPMENT, type Equipment } from "../exercises/types";
import { calorieTarget, estimateEnergy, goalDirection, NUTRITION_ENGINE_VERSION, type ActivityLevel, type RatePreference, type Sex } from "../nutrition/energy";
import { macroTargets } from "../nutrition/macros";
import { generatePlan } from "../training/generator";
import type { Experience, GeneratedPlan, Goal, TrainingProfile } from "../training/types";
import { hasBlockingIssues } from "../training/validate";
import type { PriorityGroup } from "../muscles";
import type { Joint } from "../exercises/types";

export interface SetupInput {
  primaryGoal: Goal;
  secondaryGoal: Goal | null;
  birthYear: number;
  sex: Sex | null;
  heightCm: number;
  weightKg: number;
  bodyFatPct: number | null;
  activityLevel: ActivityLevel;
  avgDailySteps: number | null;
  experience: Experience;
  daysPerWeek: number;
  sessionMinutes: number;
  preferredWeekdays: number[];
  location: "gym" | "home";
  equipment: Equipment[];
  priorities: PriorityGroup[];
  limitations: Joint[];
  excludedExerciseIds: string[];
  preferredExerciseIds: string[];
  ratePreference: RatePreference;
}

export interface SetupResult {
  trainingProfile: TrainingProfile;
  plan: GeneratedPlan;
  energy: ReturnType<typeof estimateEnergy>;
  target: ReturnType<typeof calorieTarget>;
  macros: ReturnType<typeof macroTargets>;
  strategy: string[];
  ageYears: number;
}

/** Angaben, aus denen der Generator einen Trainingsplan erstellt (ohne Körper- und Ernährungsdaten). */
export type TrainingInput = Pick<
  SetupInput,
  | "primaryGoal"
  | "secondaryGoal"
  | "experience"
  | "daysPerWeek"
  | "sessionMinutes"
  | "preferredWeekdays"
  | "location"
  | "equipment"
  | "priorities"
  | "limitations"
  | "excludedExerciseIds"
  | "preferredExerciseIds"
>;

/** Generator-Profil aus den Trainingsangaben; im Studio steht die komplette Studioausstattung zur Verfügung. */
export function trainingProfileOf(input: TrainingInput): TrainingProfile {
  return {
    experience: input.experience,
    primaryGoal: input.primaryGoal,
    secondaryGoal: input.secondaryGoal,
    daysPerWeek: input.daysPerWeek,
    sessionMinutes: input.sessionMinutes,
    preferredWeekdays: input.preferredWeekdays,
    equipment: input.location === "gym" ? [...GYM_EQUIPMENT] : input.equipment,
    excludedExerciseIds: input.excludedExerciseIds,
    preferredExerciseIds: input.preferredExerciseIds,
    limitations: input.limitations,
    priorities: input.priorities,
  };
}

/** Trainingsplan aus den Trainingsangaben; wirft, wenn der Plan blockierende Fehler hätte. */
export function generateTrainingPlan(input: TrainingInput): { trainingProfile: TrainingProfile; plan: GeneratedPlan } {
  const trainingProfile = trainingProfileOf(input);
  const plan = generatePlan(trainingProfile);
  if (hasBlockingIssues(plan.issues)) {
    throw new Error("Der Trainingsplan konnte nicht gültig erstellt werden: " + plan.issues.map((i) => i.message).join(" "));
  }
  return { trainingProfile, plan };
}

/** Ergebnis des Onboardings: Trainingsplan, Energiebedarf, Ziele und Strategie (rein regelbasiert). */
export function computeSetup(input: SetupInput, currentYear: number): SetupResult {
  const ageYears = currentYear - input.birthYear;
  const { trainingProfile, plan } = generateTrainingPlan(input);
  const energy = estimateEnergy({
    sex: input.sex,
    ageYears,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
    bodyFatPct: input.bodyFatPct,
    activityLevel: input.activityLevel,
    avgDailySteps: input.avgDailySteps,
    trainingDaysPerWeek: input.daysPerWeek,
    sessionMinutes: input.sessionMinutes,
  });
  const target = calorieTarget({
    tdee: energy.tdee,
    bmr: energy.bmr,
    weightKg: input.weightKg,
    ageYears,
    goal: input.primaryGoal,
    secondaryGoal: input.secondaryGoal,
    rate: input.ratePreference,
  });
  const macros = macroTargets({
    kcal: target.kcal,
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    inDeficit: target.dailyAdjustment < 0,
    bodyFatPct: input.bodyFatPct,
  });

  const dir = goalDirection(input.primaryGoal, input.secondaryGoal);
  const strategy: string[] = [];
  const weekly = Math.abs(target.plannedWeeklyChangeKg).toFixed(2).replace(".", ",");
  if (dir === "loss") strategy.push(`Moderates Defizit von ${Math.abs(target.dailyAdjustment)} kcal pro Tag, geplant sind etwa ${weekly} kg pro Woche.`);
  else if (dir === "gain") strategy.push(`Kleiner Überschuss von ${target.dailyAdjustment} kcal pro Tag für Muskelaufbau mit wenig Fettzunahme (ca. ${weekly} kg pro Woche).`);
  else if (dir === "recomp") strategy.push("Leichtes Defizit bei hoher Proteinzufuhr: Fett verlieren und gleichzeitig Muskeln aufbauen.");
  else strategy.push("Kalorien auf Erhaltungsniveau, damit Training und Regeneration optimal versorgt sind.");
  strategy.push(`${macros.proteinG} g Protein pro Tag unterstützen Muskelaufbau und -erhalt.`);
  strategy.push(...plan.rationale.slice(0, 1));
  if (input.priorities.length) strategy.push(plan.rationale.find((r) => r.startsWith("Priorität")) ?? "");
  strategy.push("Spotter passt dein Kalorienziel an, sobald nach etwa zwei Wochen genug Gewichts- und Ernährungsdaten vorliegen.");

  return { trainingProfile, plan, energy, target, macros, strategy: strategy.filter(Boolean), ageYears };
}

export const SETUP_VERSIONS = { nutrition: NUTRITION_ENGINE_VERSION } as const;
