import { z } from "zod";
import { EQUIPMENT } from "@/lib/domain/exercises/types";
import { PRIORITY_GROUPS } from "@/lib/domain/muscles";
import { EXPERIENCE_LEVELS, GOALS } from "@/lib/domain/training/types";

export const MIN_AGE = 18;
const thisYear = new Date().getUTCFullYear();

/** Trainingsangaben (gemeinsam für Onboarding und „Plan generieren“). */
const trainingShape = {
  primaryGoal: z.enum(GOALS),
  secondaryGoal: z.enum(GOALS).nullable(),
  experience: z.enum(EXPERIENCE_LEVELS),
  daysPerWeek: z.coerce.number().int().min(2).max(6),
  sessionMinutes: z.coerce.number().int().min(20).max(150),
  preferredWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
  location: z.enum(["gym", "home"]),
  equipment: z.array(z.enum(EQUIPMENT)),
  priorities: z.array(z.enum(PRIORITY_GROUPS)).max(3),
  limitations: z.array(z.enum(["shoulder", "knee", "lower_back", "elbow", "wrist"])),
  excludedExerciseIds: z.array(z.string().max(80)).max(50),
  preferredExerciseIds: z.array(z.string().max(80)).max(50),
};

const differentGoals = (v: { primaryGoal: string; secondaryGoal: string | null }) => v.secondaryGoal === null || v.secondaryGoal !== v.primaryGoal;
const equipmentChosen = (v: { location: string; equipment: unknown[] }) => v.location === "gym" || v.equipment.length > 0;
const DIFFERENT_GOALS = { path: ["secondaryGoal"], message: "Das Nebenziel muss sich vom Hauptziel unterscheiden." };
const EQUIPMENT_CHOSEN = { path: ["equipment"], message: "Wähle dein verfügbares Equipment." };

/** Nur die Angaben für einen neuen Trainingsplan (Training → Neuer Plan → Generieren). */
export const planGeneratorSchema = z.object(trainingShape).refine(differentGoals, DIFFERENT_GOALS).refine(equipmentChosen, EQUIPMENT_CHOSEN);
export type PlanGeneratorInput = z.infer<typeof planGeneratorSchema>;

export const onboardingSchema = z
  .object({
    ...trainingShape,
    displayName: z.string().trim().min(1, "Bitte gib einen Namen an.").max(60),
    birthYear: z.coerce
      .number()
      .int()
      .min(1920, "Bitte prüfe dein Geburtsjahr.")
      .max(thisYear - MIN_AGE, `Spotter richtet sich derzeit an Erwachsene ab ${MIN_AGE} Jahren.`),
    sex: z.enum(["male", "female"]).nullable(),
    heightCm: z.coerce.number().min(120, "Bitte prüfe deine Größe.").max(230, "Bitte prüfe deine Größe."),
    weightKg: z.coerce.number().min(35, "Bitte prüfe dein Gewicht.").max(300, "Bitte prüfe dein Gewicht."),
    bodyFatPct: z.coerce.number().min(3).max(60).nullable(),
    activityLevel: z.enum(["sedentary", "light", "moderate", "active", "very_active"]),
    avgDailySteps: z.coerce.number().int().min(0).max(60000).nullable(),
    ratePreference: z.enum(["slow", "moderate", "fast"]),
    dietType: z.enum(["omnivore", "vegetarian", "vegan", "pescetarian"]),
    allergies: z.array(z.string().trim().min(1).max(40)).max(20),
    intolerances: z.array(z.string().trim().min(1).max(40)).max(20),
    mealsPerDay: z.coerce.number().int().min(1).max(8).nullable(),
    acceptHealthProcessing: z.literal(true, { error: "Ohne diese Einwilligung kann Spotter deine Angaben nicht verarbeiten." }),
  })
  .refine(differentGoals, DIFFERENT_GOALS)
  .refine(equipmentChosen, EQUIPMENT_CHOSEN);

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type OnboardingDraft = z.input<typeof onboardingSchema>;
