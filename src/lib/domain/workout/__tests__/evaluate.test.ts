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

describe("Satztypen in der Auswertung", () => {
  const typed = (id: string, type: EvalSet["type"], w: number, r: number): EvalSet => ({ ...done(id, w, r), type });
  const hist = [
    { date: "2026-12-01", sets: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 8 }] },
    { date: "2026-11-28", sets: [{ weightKg: 80, reps: 7 }] },
    { date: "2026-11-25", sets: [{ weightKg: 77.5, reps: 7 }] },
  ];

  it("Drop-Sätze setzen keinen Wiederholungsrekord", () => {
    const r = evaluateWorkout({
      ...base,
      exercises: [bench([done("s1", 80, 8), done("s2", 80, 8), done("s3", 80, 8), typed("d1", "drop", 60, 12)])],
      history: { barbell_bench_press: [{ date: "2026-12-01", sets: [{ weightKg: 60, reps: 10 }, { weightKg: 80, reps: 8 }] }] },
    });
    expect(r.records.filter((x) => x.setId === "d1")).toEqual([]);
  });

  it("Back-off-Sätze bestimmen nicht das Arbeitsgewicht der Progression", () => {
    const r = evaluateWorkout({
      ...base,
      exercises: [bench([typed("t1", "top", 100, 10), typed("b1", "backoff", 85, 10), typed("b2", "backoff", 85, 10)])],
      history: { barbell_bench_press: [{ date: "2026-12-01", sets: [{ weightKg: 100, reps: 9, type: "top" }, { weightKg: 85, reps: 10, type: "backoff" }] }] },
    });
    const rec = r.recommendations[0].recommendation;
    expect(rec.kind).toBe("increase_weight");
    expect(rec.targets).toHaveLength(1);
    expect(rec.targets[0].weightKg).toBe(102.5);
  });

  it("verwirft unplausible Rekorde aus Tippfehlern bei gefestigter Historie", () => {
    const r = evaluateWorkout({ ...base, exercises: [bench([done("s1", 800, 8), done("s2", 80, 8), done("s3", 80, 8)])], history: { barbell_bench_press: hist } });
    expect(r.records.some((x) => x.type === "weight" || x.type === "e1rm")).toBe(false);
  });
});

describe("evaluateWorkout in der Entlastungswoche", () => {
  it("Entlastungstraining: Status und Rekorde ja, aber keine Empfehlung", () => {
    const r = evaluateWorkout({ ...base, planned: [{ plannedExerciseId: "pe1", sets: 2 }], isDeload: true, exercises: [bench([done("s1", 80, 6, 4), done("s2", 80, 6, 4)])], history: {} });
    expect(r.status.status).toBe("completed");
    expect(r.recommendations).toEqual([]);
  });

  it("Entlastungseinheiten im Verlauf zählen nicht für die nächste Empfehlung", () => {
    // Zuletzt (vor der Entlastung) 80 kg × 10/10/10 bei RIR 2; dazwischen eine Entlastungseinheit mit 80 × 6.
    const history = {
      barbell_bench_press: [
        { date: "2026-12-05", deload: true, sets: [{ weightKg: 80, reps: 6, rir: 4 }, { weightKg: 80, reps: 6, rir: 4 }] },
        { date: "2026-12-01", sets: [{ weightKg: 80, reps: 10, rir: 2 }, { weightKg: 80, reps: 10, rir: 2 }, { weightKg: 80, reps: 10, rir: 2 }] },
      ],
    };
    const sets = [done("s1", 80, 10), done("s2", 80, 10), done("s3", 80, 10)];
    const withDeload = evaluateWorkout({ ...base, exercises: [bench(sets)], history });
    const without = evaluateWorkout({ ...base, exercises: [bench(sets)], history: { barbell_bench_press: [history.barbell_bench_press[1]] } });
    expect(withDeload.recommendations[0].recommendation).toEqual(without.recommendations[0].recommendation);
    expect(withDeload.recommendations[0].recommendation.kind).toBe("increase_weight");
  });
});
