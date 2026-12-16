import { describe, expect, it } from "vitest";
import type { ManualDay, ManualExercise } from "../manual";
import { applyBulk, copyDay, generatedToManualDays } from "../plan-edit";
import { generatePlan } from "../generator";
import { buildManualPlan } from "../manual";
import { GYM_EQUIPMENT } from "../../exercises/types";

const ex = (over: Partial<ManualExercise> = {}): ManualExercise => ({
  exerciseId: "barbell-bench-press",
  sets: 3,
  repMin: 6,
  repMax: 10,
  targetRir: 2,
  restSeconds: 120,
  warmupSets: 1,
  supersetGroup: null,
  isPriority: false,
  notes: null,
  setStyle: "straight",
  startWeightKg: null,
  ...over,
});

describe("applyBulk", () => {
  it("ändert nur ausgefüllte Felder", () => {
    const out = applyBulk(ex(), { sets: 4 });
    expect(out).toEqual(ex({ sets: 4 }));
  });

  it("überschreibt nichts mit undefined", () => {
    const out = applyBulk(ex(), { sets: undefined, targetRir: undefined, restSeconds: undefined, repMin: undefined, repMax: undefined });
    expect(out).toEqual(ex());
  });

  it("hält den Wiederholungsbereich gültig", () => {
    expect(applyBulk(ex(), { repMin: 12 })).toMatchObject({ repMin: 12, repMax: 12 });
    expect(applyBulk(ex(), { repMin: 8, repMax: 5 })).toMatchObject({ repMin: 8, repMax: 8 });
  });

  it("behält zusätzliche Felder (z. B. Editor-Kennung)", () => {
    const out = applyBulk({ ...ex(), key: "k1" }, { restSeconds: 90 });
    expect(out.key).toBe("k1");
    expect(out.restSeconds).toBe(90);
  });
});

describe("copyDay", () => {
  const day: ManualDay = {
    continuesDayId: "day-1",
    name: "Push",
    weekday: 0,
    exercises: [ex({ supersetGroup: "g1" }), ex({ exerciseId: "dumbbell-fly", supersetGroup: "g1" }), ex({ exerciseId: "dip" })],
  };

  it("löst Wochentag und Fortführung und benennt die Kopie", () => {
    let n = 0;
    const out = copyDay(day, () => `new-${++n}`, "Tag 1");
    expect(out.weekday).toBeNull();
    expect(out.continuesDayId).toBeNull();
    expect(out.name).toBe("Push (Kopie)");
    expect(day.weekday).toBe(0);
  });

  it("hält Supersätze in der Kopie zusammen, mit neuer Kennung", () => {
    let n = 0;
    const out = copyDay(day, () => `new-${++n}`, "Tag 1");
    expect(out.exercises[0].supersetGroup).toBe("new-1");
    expect(out.exercises[1].supersetGroup).toBe("new-1");
    expect(out.exercises[2].supersetGroup).toBeNull();
  });

  it("nutzt den Ersatznamen für unbenannte Tage und kürzt auf 40 Zeichen", () => {
    expect(copyDay({ ...day, name: "" }, () => "x", "Tag 3").name).toBe("Tag 3 (Kopie)");
    expect(copyDay({ ...day, name: "A".repeat(40) }, () => "x", "Tag 3").name).toHaveLength(40);
  });
});

describe("generatedToManualDays", () => {
  it("übernimmt Tage, Übungen, Vorgaben und Supersätze unverändert in den Editor", () => {
    const plan = generatePlan({
      experience: "intermediate",
      primaryGoal: "muscle_gain",
      secondaryGoal: null,
      daysPerWeek: 4,
      sessionMinutes: 60,
      preferredWeekdays: [],
      equipment: [...GYM_EQUIPMENT],
      excludedExerciseIds: [],
      preferredExerciseIds: [],
      limitations: [],
      priorities: ["chest"],
    });
    const days = generatedToManualDays(plan.days);
    expect(days.map((d) => [d.name, d.weekday])).toEqual(plan.days.map((d) => [d.name, d.weekday]));
    expect(days[0].exercises.map((e) => [e.exerciseId, e.sets, e.repMin, e.repMax, e.targetRir])).toEqual(
      plan.days[0].exercises.map((e) => [e.exerciseId, e.sets, e.repMin, e.repMax, e.targetRir]),
    );
    expect(days.flatMap((d) => d.exercises).some((e) => e.isPriority)).toBe(true);
    // Im Editor ergibt der Entwurf denselben Wochenumfang wie der generierte Plan.
    const manual = buildManualPlan(days, { sessionMinutes: 60, equipment: [...GYM_EQUIPMENT], limitations: [], excludedExerciseIds: [], priorities: ["chest"] });
    const sets = (v: { muscle: string; directSets: number }[]) => Object.fromEntries(v.map((x) => [x.muscle, x.directSets]));
    expect(sets(manual.volume)).toEqual(sets(plan.volume));
  });
});
