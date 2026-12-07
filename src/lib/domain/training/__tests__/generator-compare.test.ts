import { describe, expect, it } from "vitest";
import { getExercise } from "../../exercises/catalog";
import type { Equipment } from "../../exercises/types";
import { generatePlan } from "../generator";
import type { GeneratedPlan, TrainingProfile } from "../types";

/**
 * Vergleichstests: identische Profile, bei denen nur ein Merkmal geändert wird.
 * Die Pläne müssen sich nachvollziehbar und fachlich sinnvoll unterscheiden.
 */
const GYM: Equipment[] = ["barbell", "dumbbell", "cable", "machine", "bench", "pullup_bar", "rack"];
const base: TrainingProfile = { experience: "intermediate", primaryGoal: "muscle_gain", daysPerWeek: 4, sessionMinutes: 60, equipment: GYM, priorities: [] };

const vol = (plan: GeneratedPlan, m: string) => plan.volume.find((v) => v.muscle === m)?.effectiveSets ?? 0;
const totalSets = (plan: GeneratedPlan) => plan.days.reduce((n, d) => n + d.exercises.reduce((k, e) => k + e.sets, 0), 0);

describe("Vergleich: Muskelpriorität", () => {
  const normal = generatePlan(base);
  const prio = generatePlan({ ...base, priorities: ["chest", "shoulders"] });

  it("priorisierte Muskeln bekommen mehr Wochenvolumen", () => {
    expect(vol(prio, "chest")).toBeGreaterThan(vol(normal, "chest"));
    expect(vol(prio, "side_delts")).toBeGreaterThan(vol(normal, "side_delts"));
  });

  it("das Zeitbudget wird umverteilt statt nur Sätze hinzuzufügen", () => {
    // Gesamtvolumen bleibt im gleichen Rahmen (±15 %), nicht priorisierte Muskeln geben etwas ab
    expect(Math.abs(totalSets(prio) - totalSets(normal)) / totalSets(normal)).toBeLessThan(0.15);
    expect(vol(prio, "lats") + vol(prio, "quads")).toBeLessThan(vol(normal, "lats") + vol(normal, "quads"));
  });

  it("priorisierte Übungen stehen am Anfang der Einheit (frische Muskeln)", () => {
    for (const d of prio.days) {
      const firstPrio = d.exercises.findIndex((e) => e.isPriority);
      if (firstPrio < 0) continue;
      const chestOrShoulderCompound = d.exercises.findIndex((e) => e.isPriority && getExercise(e.exerciseId)?.mechanics === "compound");
      if (chestOrShoulderCompound >= 0) expect(chestOrShoulderCompound).toBe(0);
    }
  });

  it("Grundmuskeln fallen bei ausreichend Zeit nicht weg (Waden, Bauch)", () => {
    expect(vol(prio, "calves")).toBeGreaterThan(0);
    expect(vol(prio, "abs")).toBeGreaterThan(0);
  });

  it("die Begründung nennt die Prioritäten", () => {
    expect(prio.rationale.join(" ")).toMatch(/Brust|Schulter/);
  });
});

describe("Vergleich: Trainingsziel", () => {
  it("Kraft nutzt schwere Hauptübungen, Hypertrophie mittlere Wiederholungsbereiche", () => {
    const hyp = generatePlan(base);
    const str = generatePlan({ ...base, primaryGoal: "strength" });
    const mainReps = (p: GeneratedPlan) => p.days.flatMap((d) => d.exercises.filter((e) => getExercise(e.exerciseId)?.strengthMain)).map((e) => e.repMax);
    expect(Math.min(...mainReps(str))).toBeLessThanOrEqual(6);
    expect(Math.max(...mainReps(hyp))).toBeGreaterThan(6);
    expect(str.style).toBe("strength");
    expect(hyp.style).toBe("hypertrophy");
  });
});

describe("Vergleich: Erfahrung", () => {
  it("Einsteiger bekommen weniger Wochenvolumen als Erfahrene", () => {
    const beg = generatePlan({ ...base, experience: "beginner" });
    const adv = generatePlan({ ...base, experience: "advanced", sessionMinutes: 90 });
    expect(totalSets(beg)).toBeLessThan(totalSets(adv));
  });
});

describe("Zeitbudget über 3, 4 und 5 Tage", () => {
  for (const days of [3, 4, 5]) {
    for (const minutes of [45, 60, 75]) {
      it(`${days} Tage × ${minutes} min: jede Einheit passt ins Budget`, () => {
        const plan = generatePlan({ ...base, daysPerWeek: days, sessionMinutes: minutes });
        expect(plan.days).toHaveLength(days);
        for (const d of plan.days) expect(d.estimatedMinutes).toBeLessThanOrEqual(minutes);
        for (const m of ["chest", "lats", "quads", "hamstrings"]) expect(vol(plan, m)).toBeGreaterThan(0);
      });
    }
  }
});

describe("Eingeschränktes Equipment", () => {
  it("nur Kurzhanteln und Bank: keine Langhantel-, Kabel- oder Maschinenübungen", () => {
    const plan = generatePlan({ ...base, equipment: ["dumbbell", "bench"] });
    for (const d of plan.days)
      for (const e of d.exercises) {
        const ex = getExercise(e.exerciseId)!;
        expect(ex.equipment.every((q) => ["dumbbell", "bench", "bodyweight"].includes(q))).toBe(true);
      }
  });
});
