import { describe, expect, it } from "vitest";
import { rankAlternatives } from "../alternatives";
import { getExercise } from "../catalog";

const FULL_GYM = ["barbell", "dumbbell", "ez_bar", "rack", "bench", "pullup_bar", "dip_station", "cable", "machine", "smith_machine", "band"] as const;

describe("rankAlternatives", () => {
  it("schlägt nur Übungen mit vorhandener Ausstattung vor", () => {
    const alts = rankAlternatives("barbell_bench_press", { equipment: ["dumbbell", "bench"], limitations: [], excludedExerciseIds: [] }, 50);
    expect(alts.length).toBeGreaterThan(0);
    for (const a of alts) expect(a.exercise.equipment.every((e) => ["dumbbell", "bench", "bodyweight"].includes(e))).toBe(true);
  });

  it("lässt ausgeschlossene Übungen weg", () => {
    const first = rankAlternatives("barbell_bench_press", null)[0].exercise.id;
    const filtered = rankAlternatives("barbell_bench_press", { equipment: [...FULL_GYM], limitations: [], excludedExerciseIds: [first] }, 50);
    expect(filtered.some((a) => a.exercise.id === first)).toBe(false);
  });

  it("stellt Übungen mit Konflikt zu Einschränkungen nach hinten und markiert sie", () => {
    const limited = rankAlternatives("barbell_bench_press", { equipment: [...FULL_GYM], limitations: ["shoulder"], excludedExerciseIds: [] }, 1000);
    const firstCaution = limited.findIndex((a) => a.caution !== null);
    expect(firstCaution).toBeGreaterThan(-1);
    expect(limited.slice(firstCaution).every((a) => a.caution !== null)).toBe(true);
    expect(limited[firstCaution].caution).toContain("Einschränkung");
  });

  it("passt Zielmuskeln oder Bewegungsmuster an", () => {
    const bench = getExercise("barbell_bench_press")!;
    for (const a of rankAlternatives("barbell_bench_press", null, 50)) {
      const fits = a.exercise.primary.some((m) => bench.primary.includes(m)) || a.exercise.pattern === bench.pattern || bench.alternatives.includes(a.exercise.id);
      expect(fits).toBe(true);
    }
  });
});
