import { describe, expect, it } from "vitest";
import { loadModeOf } from "../../exercises/catalog";
import { recommendProgression, type SessionPerformance } from "../../progression/engine";
import { evaluateWorkout, type EvalExercise, type EvalSet } from "../evaluate";
import { applyAction, createWorkout, workoutTotals, type Workout } from "../session";
import { describeSet, isDoneWorkingSet } from "../sets";
import { compareSessions, sessionFigures } from "../summary";

const at = "2026-12-06T10:10:00Z";
const s = (date: string, ...sets: [number, number][]): SessionPerformance => ({ date, sets: sets.map(([weightKg, reps]) => ({ weightKg, reps, rir: null })) });
const assistedInput = { repMin: 6, repMax: 10, targetRir: 2, targetSets: 3, incrementKg: 5, loadMode: "assisted" as const };

describe("Erfassungsart im Katalog", () => {
  it("unterscheidet Last, Unterstützung und Zeit", () => {
    expect(loadModeOf("barbell_bench_press")).toBe("load");
    expect(loadModeOf("assisted_pull_up")).toBe("assisted");
    expect(loadModeOf("plank")).toBe("time");
    expect(loadModeOf("unbekannt")).toBe("load");
  });
});

describe("Progression mit Unterstützung", () => {
  it("oberer Bereich geschafft → weniger Unterstützung, nicht mehr", () => {
    const r = recommendProgression({ ...assistedInput, history: [s("2026-12-01", [30, 10], [30, 10], [30, 10])] });
    expect(r.kind).toBe("increase_weight");
    expect(r.targets[0]).toEqual({ weightKg: 25, reps: 6 });
    expect(r.reason).toContain("25 kg Unterstützung");
  });
  it("zweimal unter dem Bereich → mehr Unterstützung", () => {
    const r = recommendProgression({ ...assistedInput, history: [s("2026-12-03", [20, 4], [20, 4], [20, 5]), s("2026-12-01", [20, 5], [20, 4], [20, 4])] });
    expect(r.kind).toBe("reduce_weight");
    expect(r.targets[0].weightKg).toBe(25);
  });
  it("ohne Unterstützung im oberen Bereich → Wiederholungen statt Gewicht", () => {
    const r = recommendProgression({ ...assistedInput, history: [s("2026-12-01", [0, 10], [0, 10], [0, 10])] });
    expect(r.kind).toBe("increase_reps");
    expect(r.targets[0].weightKg).toBeNull();
  });
  it("sonst gleiche Unterstützung, mehr Wiederholungen", () => {
    const r = recommendProgression({ ...assistedInput, history: [s("2026-12-01", [30, 8], [30, 7], [30, 6])] });
    expect(r.kind).toBe("increase_reps");
    expect(r.targets.every((t) => t.weightKg === 30)).toBe(true);
  });
});

describe("Auswertung nach Erfassungsart", () => {
  const base = { isSpontaneous: false, startedAt: "2026-12-06T10:00:00Z", finishedAt: "2026-12-06T11:00:00Z", abortedByUser: false };
  const set = (id: string, weightKg: number | null, reps: number | null, durationSeconds: number | null = null): EvalSet => ({
    id, type: "working", weightKg, reps, rir: null, durationSeconds, completedAt: at,
  });

  it("Unterstützung: keine Rekorde, Empfehlung reduziert die Unterstützung", () => {
    const ex: EvalExercise = {
      exerciseId: "assisted_pull_up", plannedExerciseId: "pe1", plan: { sets: 3, repMin: 6, repMax: 10, targetRir: 2 }, incrementKg: 5, loadMode: "assisted",
      sets: [set("a1", 20, 10), set("a2", 20, 10), set("a3", 20, 10)],
    };
    const history = { assisted_pull_up: [{ date: "2026-12-01", sets: [{ weightKg: 30, reps: 8 }] }] };
    const r = evaluateWorkout({ ...base, planned: [{ plannedExerciseId: "pe1", sets: 3 }], exercises: [ex], history });
    expect(r.records).toEqual([]);
    expect(r.recommendations[0].recommendation.targets[0].weightKg).toBe(15);
  });

  it("Halteübung: Sätze mit Dauer zählen für den Status, ohne Rekorde und Empfehlung", () => {
    const ex: EvalExercise = {
      exerciseId: "plank", plannedExerciseId: "pe1", plan: { sets: 2, repMin: 8, repMax: 12, targetRir: 2 }, incrementKg: 2.5, loadMode: "time",
      sets: [set("p1", null, null, 45), set("p2", null, null, 40)],
    };
    const r = evaluateWorkout({ ...base, planned: [{ plannedExerciseId: "pe1", sets: 2 }], exercises: [ex], history: {} });
    expect(r.status.status).toBe("completed");
    expect(r.records).toEqual([]);
    expect(r.recommendations).toEqual([]);
  });
});

describe("Zahlen und Vergleich", () => {
  const set = (weightKg: number | null, reps: number | null, durationSeconds: number | null = null) => ({ type: "working", weightKg, reps, rir: null, durationSeconds, completedAt: at });

  it("Unterstützung zählt nicht als Volumen, bester Satz = wenigste Unterstützung", () => {
    const f = sessionFigures([{ exerciseId: "assisted_pull_up", sets: [set(30, 8), set(20, 6)] }]);
    expect(f.volumeKg).toBe(0);
    expect(f.exercises[0].bestE1rm).toBeNull();
    expect(f.exercises[0].topSet).toEqual({ weightKg: 20, reps: 6 });
  });

  it("Halteübung: Dauer summiert, Vergleich in Sekunden", () => {
    const now = sessionFigures([{ exerciseId: "plank", sets: [set(null, null, 50), set(null, null, 40)] }]);
    const before = sessionFigures([{ exerciseId: "plank", sets: [set(null, null, 45), set(null, null, 30)] }]);
    expect(now.workingSets).toBe(2);
    expect(now.exercises[0].durationSeconds).toBe(90);
    expect(compareSessions(now, before).exercises[0]).toMatchObject({ metric: "duration", current: 90, previous: 75, trend: "up" });
  });

  it("weniger Unterstützung ist ein Fortschritt", () => {
    const now = sessionFigures([{ exerciseId: "assisted_pull_up", sets: [set(20, 8)] }]);
    const before = sessionFigures([{ exerciseId: "assisted_pull_up", sets: [set(30, 8)] }]);
    expect(compareSessions(now, before).exercises[0]).toMatchObject({ metric: "assist", current: 20, previous: 30, trend: "up" });
  });
});

describe("Trainingsmodus", () => {
  let n = 0;
  const id = () => `id-${++n}`;
  const mk = (exerciseId: string): Workout =>
    createWorkout(
      {
        name: "Test", planVersionId: null, trainingDayId: null, scheduledDate: null,
        exercises: [{ exerciseId, plannedExerciseId: null, plan: null, warmupSets: 0, previous: [{ weightKg: null, reps: 0, durationSeconds: 40 }], recommendation: null }],
      },
      { id, now: "2026-12-06T10:00:00Z" },
    );
  const ctx = { now: "2026-12-06T10:05:00Z", id };

  it("Halteübung: Dauer aus der letzten Einheit vorbelegt, Abhaken nur mit Dauer", () => {
    let w = mk("plank");
    const ex = w.exercises[0];
    expect(ex.sets[0].durationSeconds).toBe(40);
    expect(ex.sets[0].reps).toBeNull();
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { durationSeconds: 0 } }, ctx);
    expect(applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx)).toBe(w);
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { durationSeconds: 5000 } }, ctx);
    // Über 3600 s wird nicht still begrenzt, sondern nicht übernommen (keine Angabe → nicht abhakbar).
    expect(w.exercises[0].sets[0].durationSeconds).toBeNull();
    expect(applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx)).toBe(w);
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { durationSeconds: 3600 } }, ctx);
    expect(w.exercises[0].sets[0].durationSeconds).toBe(3600);
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx);
    expect(w.exercises[0].sets[0].completedAt).not.toBeNull();
    expect(workoutTotals(w).workingSets).toBe(1);
  });

  it("Unterstützung zählt nicht ins Volumen", () => {
    let w = mk("assisted_pull_up");
    const ex = w.exercises[0];
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { weightKg: 30, reps: 8 } }, ctx);
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx);
    expect(workoutTotals(w)).toMatchObject({ workingSets: 1, reps: 8, volumeKg: 0 });
  });
});

describe("Satzdarstellung", () => {
  it("je nach Erfassungsart", () => {
    expect(describeSet({ weightKg: 80, reps: 8 }, "load")).toBe("80×8");
    expect(describeSet({ weightKg: null, reps: 8 }, "load")).toBe("8 Wdh.");
    expect(describeSet({ weightKg: 22.5, reps: 8 }, "assisted")).toBe("−22,5 kg×8");
    expect(describeSet({ weightKg: null, reps: 0, durationSeconds: 45 }, "time")).toBe("45 s");
    expect(describeSet({ weightKg: 10, reps: 0, durationSeconds: 45 }, "time")).toBe("10 kg · 45 s");
  });
  it("erledigt = Wiederholungen oder Dauer", () => {
    expect(isDoneWorkingSet({ type: "working", reps: null, durationSeconds: 30, completedAt: at })).toBe(true);
    expect(isDoneWorkingSet({ type: "working", reps: 0, durationSeconds: 0, completedAt: at })).toBe(false);
    expect(isDoneWorkingSet({ type: "warmup", reps: 8, completedAt: at })).toBe(false);
  });
});
