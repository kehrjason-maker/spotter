import { describe, expect, it } from "vitest";
import { compareSessions, sessionFigures, type SummaryExercise } from "../summary";

const done = "2026-12-01T10:00:00Z";
const set = (weightKg: number | null, reps: number | null, extra: Partial<{ type: string; completedAt: string | null; rir: number | null }> = {}) => ({
  type: "working",
  weightKg,
  reps,
  rir: null,
  completedAt: done,
  ...extra,
});

describe("sessionFigures", () => {
  it("zählt nur erledigte Arbeitssätze mit Wiederholungen", () => {
    const ex: SummaryExercise[] = [
      {
        exerciseId: "barbell_bench_press",
        sets: [set(40, 10, { type: "warmup" }), set(80, 8), set(80, 7), set(80, null), set(80, 8, { completedAt: null })],
      },
    ];
    const f = sessionFigures(ex);
    expect(f.workingSets).toBe(2);
    expect(f.reps).toBe(15);
    expect(f.volumeKg).toBe(1200);
    expect(f.exercises[0].topSet).toEqual({ weightKg: 80, reps: 8 });
    expect(f.exercises[0].bestE1rm).toBeCloseTo(101.3, 1);
  });

  it("ordnet Sätze den Hauptmuskeln zu", () => {
    const f = sessionFigures([{ exerciseId: "barbell_bench_press", sets: [set(80, 8), set(80, 8)] }]);
    expect(f.muscles[0]).toEqual({ muscle: "chest", sets: 2 });
  });

  it("Drop-Sätze zählen als Arbeitssätze, Körpergewicht ohne Volumen", () => {
    const f = sessionFigures([{ exerciseId: "pull_up", sets: [set(null, 10), set(null, 6, { type: "drop" })] }]);
    expect(f.workingSets).toBe(2);
    expect(f.volumeKg).toBe(0);
    expect(f.exercises[0].bestE1rm).toBeNull();
  });
});

describe("compareSessions", () => {
  it("vergleicht nur Übungen, die in beiden Einheiten trainiert wurden", () => {
    const now = sessionFigures([
      { exerciseId: "barbell_bench_press", sets: [set(82.5, 8)] },
      { exerciseId: "pull_up", sets: [set(null, 10)] },
      { exerciseId: "back_squat", sets: [set(100, 5)] },
    ]);
    const before = sessionFigures([
      { exerciseId: "barbell_bench_press", sets: [set(80, 8)] },
      { exerciseId: "pull_up", sets: [set(null, 10)] },
    ]);
    const c = compareSessions(now, before);
    expect(c.exercises.map((e) => [e.exerciseId, e.trend])).toEqual([
      ["barbell_bench_press", "up"],
      ["pull_up", "same"],
    ]);
    expect(c.setsDelta).toBe(1);
    expect(c.volumeDeltaKg).toBe(82.5 * 8 + 500 - 640);
  });

  it("kleine Schwankungen des 1RM gelten als gleich", () => {
    const a = sessionFigures([{ exerciseId: "barbell_bench_press", sets: [set(80, 8)] }]);
    const b = sessionFigures([{ exerciseId: "barbell_bench_press", sets: [set(80, 8, { rir: 0 })] }]);
    expect(compareSessions(a, b).exercises[0].trend).toBe("same");
  });
});
