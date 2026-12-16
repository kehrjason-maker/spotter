import { describe, expect, it } from "vitest";
import { planGeneratorSchema } from "@/lib/validation/onboarding";
import { computeSetup, generateTrainingPlan, trainingProfileOf, type SetupInput } from "../setup";

const input: SetupInput = {
  primaryGoal: "fat_loss",
  secondaryGoal: null,
  birthYear: 1994,
  sex: "male",
  heightCm: 180,
  weightKg: 85,
  bodyFatPct: null,
  activityLevel: "light",
  avgDailySteps: null,
  experience: "intermediate",
  daysPerWeek: 4,
  sessionMinutes: 60,
  preferredWeekdays: [],
  location: "gym",
  equipment: [],
  priorities: ["chest"],
  limitations: [],
  excludedExerciseIds: [],
  preferredExerciseIds: [],
  ratePreference: "moderate",
};

describe("computeSetup", () => {
  it("erzeugt Plan, Kalorienziel, Makros und Strategie", () => {
    const r = computeSetup(input, 2026);
    expect(r.ageYears).toBe(32);
    expect(r.plan.days).toHaveLength(4);
    expect(r.target.kcal).toBeLessThan(r.energy.tdee);
    expect(r.macros.proteinG).toBeGreaterThan(150);
    expect(r.strategy.join(" ")).toMatch(/Defizit/);
    expect(r.strategy.join(" ")).toMatch(/Priorität Brust/);
  });

  it("nutzt im Homegym nur das angegebene Equipment", () => {
    const r = computeSetup({ ...input, location: "home", equipment: ["dumbbell", "bench"] }, 2026);
    expect(r.trainingProfile.equipment).toEqual(["dumbbell", "bench"]);
  });
});

describe("generateTrainingPlan (nur Plan, ohne Körperdaten)", () => {
  const training = {
    primaryGoal: "muscle_gain" as const,
    secondaryGoal: null,
    experience: "beginner" as const,
    daysPerWeek: 3,
    sessionMinutes: 45,
    preferredWeekdays: [0, 2, 4],
    location: "gym" as const,
    equipment: [],
    priorities: [],
    limitations: [],
    excludedExerciseIds: [],
    preferredExerciseIds: [],
  };

  it("liefert denselben Plan wie das Onboarding mit gleichen Trainingsangaben", () => {
    const a = generateTrainingPlan({ ...input, ...training }).plan;
    const b = computeSetup({ ...input, ...training }, 2026).plan;
    expect(a).toEqual(b);
    expect(a.days).toHaveLength(3);
    expect(a.days.map((d) => d.weekday)).toEqual([0, 2, 4]);
  });

  it("nutzt im Studio die komplette Ausstattung, zu Hause nur die gewählte", () => {
    expect(trainingProfileOf(training).equipment.length).toBeGreaterThan(5);
    expect(trainingProfileOf({ ...training, location: "home", equipment: ["dumbbell"] }).equipment).toEqual(["dumbbell"]);
  });

  it("Schema prüft nur Trainingsangaben: Homegym ohne Equipment und gleiches Nebenziel sind Fehler", () => {
    expect(planGeneratorSchema.safeParse(training).success).toBe(true);
    const home = planGeneratorSchema.safeParse({ ...training, location: "home", equipment: [] });
    expect(home.success).toBe(false);
    expect(home.error?.issues[0]?.path).toEqual(["equipment"]);
    const same = planGeneratorSchema.safeParse({ ...training, secondaryGoal: "muscle_gain" });
    expect(same.error?.issues[0]?.path).toEqual(["secondaryGoal"]);
  });
});
