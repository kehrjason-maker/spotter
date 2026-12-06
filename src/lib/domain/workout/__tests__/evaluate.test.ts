import { describe, expect, it } from "vitest";
import { evaluateWorkout, resolveRecommendation, type EvalExercise, type EvalSet } from "../evaluate";

const done = (id: string, weightKg: number | null, reps: number, rir: number | null = 2): EvalSet => ({
  id, type: "working", weightKg, reps, rir, completedAt: "2026-12-06T10:10:00Z",
});
const open = (id: string): EvalSet => ({ id, type: "working", weightKg: 80, reps: 8, rir: null, completedAt: null });

const bench = (sets: EvalSet[]): EvalExercise => ({
  exerciseId: "barbell_bench_press",
  plannedExerciseId: "pe1",
  plan: { sets: 3, repMin: 6, repMax: 10, targetRir: 2 },
  incrementKg: 2.5,
  sets,
});

const base = {
  isSpontaneous: false,
  startedAt: "2026-12-06T10:00:00Z",
  finishedAt: "2026-12-06T11:00:00Z",
  abortedByUser: false,
  planned: [{ plannedExerciseId: "pe1", sets: 3 }],
};

describe("evaluateWorkout", () => {
  it("erste Einheit: keine Rekorde, aber Empfehlung", () => {
    const r = evaluateWorkout({ ...base, exercises: [bench([done("s1", 80, 8), done("s2", 80, 8), done("s3", 80, 7)])], history: {} });
    expect(r.status.status).toBe("completed");
    expect(r.records).toEqual([]);
    expect(r.recommendations).toHaveLength(1);
    expect(r.recommendations[0].recommendation.kind).toBe("increase_reps");
  });

  it("erkennt Gewichts- und e1RM-Rekord mit Satz-ID", () => {
    const history = { barbell_bench_press: [{ date: "2026-12-01", sets: [{ weightKg: 80, reps: 8, rir: 2 }] }] };
    const r = evaluateWorkout({ ...base, exercises: [bench([done("s1", 85, 6), done("s2", 80, 8), done("s3", 80, 8)])], history });
    const types = r.records.map((x) => `${x.type}:${x.setId}`).sort();
    expect(types).toContain("weight:s1");
    expect(types).toContain("e1rm:s1");
  });

  it("Aufwärmsätze und offene Sätze zählen weder für Status noch für Rekorde", () => {
    const warm: EvalSet = { ...done("w1", 200, 1), type: "warmup" };
    const history = { barbell_bench_press: [{ date: "2026-12-01", sets: [{ weightKg: 80, reps: 8 }] }] };
    const r = evaluateWorkout({ ...base, exercises: [bench([warm, done("s1", 80, 8), open("s2"), open("s3")])], history });
    expect(r.records).toEqual([]);
    expect(r.status.status).toBe("partial");
    expect(r.status.completionRatio).toBe(0.33);
  });

  it("übersprungene Übung ohne Sätze bekommt keine Empfehlung", () => {
    const r = evaluateWorkout({ ...base, exercises: [bench([open("s1")])], history: {} });
    expect(r.recommendations).toEqual([]);
    expect(r.status.status).toBe("aborted");
  });

  it("ungeplante Übung: Rekorde ja, Empfehlung nein", () => {
    const extra: EvalExercise = { exerciseId: "cable_curl", plannedExerciseId: null, plan: null, incrementKg: 2.5, sets: [done("c1", 25, 12)] };
    const history = { cable_curl: [{ date: "2026-12-01", sets: [{ weightKg: 20, reps: 12 }] }] };
    const r = evaluateWorkout({ ...base, isSpontaneous: true, planned: [], exercises: [extra], history });
    expect(r.status.status).toBe("completed");
    expect(r.records.map((x) => x.type)).toContain("weight");
    expect(r.recommendations).toEqual([]);
  });

  it("Körpergewichtsübung: Wiederholungsrekord ohne Gewichtsrekord", () => {
    const pull: EvalExercise = { exerciseId: "pull_up", plannedExerciseId: null, plan: null, incrementKg: 0, sets: [done("p1", null, 10)] };
    const history = { pull_up: [{ date: "2026-12-01", sets: [{ weightKg: 0, reps: 8 }] }] };
    const r = evaluateWorkout({ ...base, isSpontaneous: true, planned: [], exercises: [pull], history });
    expect(r.records.map((x) => x.type)).toEqual(["reps_at_weight"]);
  });
});

describe("resolveRecommendation", () => {
  it("gleiches Gewicht → angenommen", () => {
    expect(resolveRecommendation([{ weightKg: 82.5, reps: 8 }], [done("a", 82.5, 7)])).toEqual({ status: "accepted", override: null });
  });
  it("anderes Gewicht → überschrieben mit Ist-Werten", () => {
    expect(resolveRecommendation([{ weightKg: 82.5, reps: 8 }], [done("a", 80, 8)])).toEqual({ status: "overridden", override: { weightKg: 80, reps: 8 } });
  });
  it("ohne erledigte Sätze keine Aussage", () => {
    expect(resolveRecommendation([{ weightKg: 82.5, reps: 8 }], [open("a")])).toBeNull();
  });
});
