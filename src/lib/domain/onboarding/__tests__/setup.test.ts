import { describe, expect, it } from "vitest";
import { computeSetup, type SetupInput } from "../setup";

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
