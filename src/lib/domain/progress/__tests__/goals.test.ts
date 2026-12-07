import { describe, expect, it } from "vitest";
import { goalBaseline, goalProgress, type TrainingGoal } from "../goals";

const s = (date: string, ...sets: [number, number, string?][]) => ({ date, sets: sets.map(([weightKg, reps, type]) => ({ weightKg, reps, rir: null, type })) });
const goal = (g: Partial<TrainingGoal>): TrainingGoal => ({ id: "g", kind: "exercise_weight", exerciseId: "bench", muscleId: null, targetValue: 120, baselineValue: 100, createdAt: "2026-11-01", ...g });
const empty = { history: {}, sessionsPerWeek: [], muscleDaysPerWeek: {} };

describe("goalProgress", () => {
  it("Gewichtsziel mit Zwischenziel; Aufwärm- und Drop-Sätze zählen nicht", () => {
    const p = goalProgress(goal({}), { ...empty, history: { bench: [s("2026-12-05", [110, 3], [130, 1, "warmup"], [125, 2, "drop"])] } });
    expect(p.current).toBe(110);
    expect(p.share).toBeCloseTo(0.5);
    expect(p.achieved).toBe(false);
    expect(p.milestone).toBe("Nächster Schritt: 115 kg");
  });
  it("ohne Daten kein Fortschritt", () => {
    const p = goalProgress(goal({}), empty);
    expect(p.current).toBeNull();
    expect(p.share).toBeNull();
    expect(p.status).toBe("Noch keine Daten");
  });
  it("Wiederholungsziel erreicht", () => {
    const p = goalProgress(goal({ kind: "exercise_reps", exerciseId: "pullup", targetValue: 10, baselineValue: 6 }), { ...empty, history: { pullup: [s("2026-12-05", [0, 10])] } });
    expect(p.achieved).toBe(true);
  });
  it("Trainings pro Woche über die letzten 4 Wochen", () => {
    const p = goalProgress(goal({ kind: "weekly_sessions", exerciseId: null, targetValue: 4 }), { ...empty, sessionsPerWeek: [2, 4, 4, 3, 4] });
    expect(p.status).toMatch(/In 3 von 4 Wochen/);
    expect(p.achieved).toBe(false);
  });
  it("Kraft halten: Verlust über 5 % wird benannt", () => {
    const p = goalProgress(goal({ kind: "maintain_strength", targetValue: null, baselineValue: 100 }), { ...empty, history: { bench: [s("2026-12-05", [80, 5])] } });
    expect(p.status).toMatch(/Gesunken/);
  });
  it("Ausgangswert", () => {
    expect(goalBaseline("exercise_weight", [s("1", [100, 5]), s("2", [105, 1])])).toBe(105);
    expect(goalBaseline("exercise_reps", [])).toBeNull();
  });
});
