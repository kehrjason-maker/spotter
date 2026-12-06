import { describe, expect, it } from "vitest";
import { buildManualPlan, defaultPrescription, type ManualContext, type ManualDay } from "../manual";

const ctx: ManualContext = { equipment: ["barbell", "rack", "bench", "dumbbell", "cable"], sessionMinutes: 60, limitations: [], excludedExerciseIds: [], priorities: ["chest"] };
const ex = (exerciseId: string, over = {}) => ({ exerciseId, ...defaultPrescription(exerciseId), ...over });

describe("Manueller Plan", () => {
  it("berechnet Dauer, Volumen und Priorität", () => {
    const days: ManualDay[] = [{ name: "Push", weekday: 0, exercises: [ex("barbell_bench_press"), ex("cable_fly")] }];
    const r = buildManualPlan(days, ctx);
    expect(r.days[0].estimatedMinutes).toBeGreaterThan(10);
    expect(r.days[0].exercises[0].isPriority).toBe(true);
    expect(r.volume.find((v) => v.muscle === "chest")!.directSets).toBe(6);
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });

  it("Startwerte: Grundübung schwerer als Isolation", () => {
    expect(defaultPrescription("barbell_bench_press")).toMatchObject({ repMin: 6, repMax: 10, warmupSets: 1 });
    expect(defaultPrescription("cable_fly")).toMatchObject({ repMin: 10, repMax: 15, warmupSets: 0 });
    expect(defaultPrescription("nordic_curl")).toMatchObject({ repMin: 3, repMax: 8 });
  });

  it("blockiert echte Fehler", () => {
    const days: ManualDay[] = [
      { name: "A", weekday: 0, exercises: [ex("barbell_bench_press"), ex("barbell_bench_press")] },
      { name: "B", weekday: 0, exercises: [] },
      { name: "C", weekday: 2, exercises: [ex("cable_fly", { repMin: 12, repMax: 8 })] },
    ];
    const codes = buildManualPlan(days, ctx).issues.filter((i) => i.severity === "error").map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["duplicate_exercise", "empty_day", "duplicate_weekday", "invalid_reps"]));
  });

  it("Nutzerentscheidungen sind nur Hinweise", () => {
    const days: ManualDay[] = [{ name: "Lang", weekday: 1, exercises: [ex("leg_press"), ...["back_squat", "romanian_deadlift", "hip_thrust", "leg_extension", "lying_leg_curl", "standing_calf_raise"].map((id) => ex(id, { sets: 5 }))] }];
    const r = buildManualPlan(days, { ...ctx, equipment: ["barbell"], limitations: ["knee"] });
    const warnings = r.issues.filter((i) => i.severity === "warning").map((i) => i.code);
    expect(warnings).toEqual(expect.arrayContaining(["missing_equipment", "over_time_budget", "limitation_conflict"]));
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
});
