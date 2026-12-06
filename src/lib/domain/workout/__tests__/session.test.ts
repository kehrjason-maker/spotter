import { describe, expect, it } from "vitest";
import {
  applyAction,
  createWorkout,
  openWorkingSets,
  parseDecimal,
  workoutForEdit,
  plannedFromWorkout,
  workoutStatus,
  workoutTotals,
  type Workout,
  type WorkoutTemplate,
} from "../session";

let n = 0;
const id = () => `id-${++n}`;
const T0 = "2026-12-06T10:00:00.000Z";
const at = (min: number) => new Date(Date.parse(T0) + min * 60000).toISOString();
const ctx = (min = 1) => ({ id, now: at(min) });

const template: WorkoutTemplate = {
  name: "Oberkörper A",
  planVersionId: "v1",
  trainingDayId: "d1",
  scheduledDate: "2026-12-06",
  exercises: [
    {
      exerciseId: "barbell_bench_press",
      plannedExerciseId: "pe1",
      plan: { sets: 3, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 150 },
      warmupSets: 1,
      previous: [{ weightKg: 80, reps: 8 }, { weightKg: 80, reps: 7 }],
      recommendation: null,
    },
    {
      exerciseId: "lat_pulldown",
      plannedExerciseId: "pe2",
      plan: { sets: 2, repMin: 8, repMax: 12, targetRir: 2, restSeconds: 90 },
      warmupSets: 0,
      previous: [],
      recommendation: { id: "r1", kind: "increase_weight", reason: "x", targets: [{ weightKg: 60, reps: 9 }] },
    },
  ],
};

function start(): Workout {
  return createWorkout(template, { id, now: T0 });
}

function completeAll(w: Workout, exIndex: number, count: number): Workout {
  let cur = w;
  const ex = cur.exercises[exIndex];
  for (const s of ex.sets.filter((x) => x.type === "working").slice(0, count)) {
    cur = applyAction(cur, { type: "toggleSet", exerciseId: ex.id, setId: s.id }, ctx(2));
  }
  return cur;
}

describe("Workout anlegen", () => {
  it("übernimmt Plan, Aufwärmsätze und Vorbelegung", () => {
    const w = start();
    expect(w.isSpontaneous).toBe(false);
    const bench = w.exercises[0];
    expect(bench.sets.map((s) => s.type)).toEqual(["warmup", "working", "working", "working"]);
    // letzte Leistung: Satz 3 übernimmt den letzten bekannten Satz
    expect(bench.sets.filter((s) => s.type === "working").map((s) => [s.weightKg, s.reps])).toEqual([
      [80, 8],
      [80, 7],
      [80, 7],
    ]);
    expect(bench.sets[0].weightKg).toBeNull(); // Aufwärmsatz ohne Vorgabe
  });

  it("Empfehlung hat Vorrang vor letzter Leistung", () => {
    const pull = start().exercises[1];
    expect(pull.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [60, 9],
      [60, 9],
    ]);
  });

  it("ohne Daten bleiben Felder leer statt 0", () => {
    const w = createWorkout(
      { ...template, exercises: [{ ...template.exercises[0], previous: [], warmupSets: 0 }] },
      { id, now: T0 },
    );
    expect(w.exercises[0].sets.every((s) => s.weightKg === null && s.reps === null)).toBe(true);
  });

  it("freies Training ist spontan", () => {
    const w = createWorkout({ name: "Freies Training", planVersionId: null, trainingDayId: null, scheduledDate: null, exercises: [] }, { id, now: T0 });
    expect(w.isSpontaneous).toBe(true);
  });
});

describe("Sätze erfassen", () => {
  it("erledigter Satz startet die geplante Pause", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w = applyAction(w0, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx(5));
    expect(w.exercises[0].sets[1].completedAt).toBe(at(5));
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(5)) + 150_000).toISOString());
    expect(w.updatedAt).toBe(at(5));
  });

  it("Aufwärmsatz startet keine Pause", () => {
    const w0 = applyAction(start(), { type: "updateSet", exerciseId: "", setId: "", patch: {} }, ctx());
    const ex = w0.exercises[0];
    const w1 = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { weightKg: 40, reps: 10 } }, ctx());
    const w2 = applyAction(w1, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx(2));
    expect(w2.exercises[0].sets[0].completedAt).not.toBeNull();
    expect(w2.restEndsAt).toBeNull();
  });

  it("Satz ohne Wiederholungen kann nicht erledigt werden", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w1 = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { reps: null } }, ctx());
    const w2 = applyAction(w1, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx());
    expect(w2.exercises[0].sets[1].completedAt).toBeNull();
  });

  it("erneutes Antippen macht den Satz wieder offen", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w1 = applyAction(w0, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx());
    const w2 = applyAction(w1, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx());
    expect(w2.exercises[0].sets[1].completedAt).toBeNull();
  });

  it("Eingaben werden begrenzt und gerundet", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 82.456, reps: 999, rir: 1.3 } }, ctx());
    expect(w.exercises[0].sets[1]).toMatchObject({ weightKg: 82.46, reps: 200, rir: 1.5 });
  });

  it("neuer Satz übernimmt den letzten Arbeitssatz", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w = applyAction(w0, { type: "addSet", exerciseId: ex.id }, ctx());
    expect(w.exercises[0].sets.at(-1)).toMatchObject({ type: "working", weightKg: 80, reps: 7, completedAt: null });
  });

  it("Pause anpassen und beenden", () => {
    const w0 = applyAction(start(), { type: "startRest", seconds: 60 }, ctx(0));
    const w1 = applyAction(w0, { type: "adjustRest", seconds: 15 }, ctx(0));
    expect(Date.parse(w1.restEndsAt!) - Date.parse(T0)).toBe(75_000);
    const w2 = applyAction(w1, { type: "adjustRest", seconds: -120 }, ctx(0));
    expect(w2.restEndsAt).toBeNull();
  });
});

describe("Übungen ändern", () => {
  it("Ersetzen behält den Planbezug, verwirft die alte Empfehlung", () => {
    const w0 = start();
    const pull = w0.exercises[1];
    const w = applyAction(w0, { type: "replaceExercise", exerciseId: pull.id, newExerciseId: "pull_up", previous: [] }, ctx());
    expect(w.exercises[1]).toMatchObject({ exerciseId: "pull_up", plannedExerciseId: "pe2", recommendation: null });
    expect(w.exercises[1].sets.every((s) => s.weightKg === null && s.reps === null)).toBe(true);
  });

  it("zusätzliche Übung ist ungeplant", () => {
    const w = applyAction(start(), { type: "addExercise", newExerciseId: "cable_curl", previous: [{ weightKg: 20, reps: 12 }] }, ctx());
    expect(w.exercises.at(-1)).toMatchObject({ plannedExerciseId: null, plan: null });
    expect(w.exercises.at(-1)!.sets).toHaveLength(1);
  });

  it("Reihenfolge ändern", () => {
    const w0 = start();
    const w = applyAction(w0, { type: "moveExercise", exerciseId: w0.exercises[1].id, direction: -1 }, ctx());
    expect(w.exercises.map((e) => e.exerciseId)).toEqual(["lat_pulldown", "barbell_bench_press"]);
    expect(applyAction(w, { type: "moveExercise", exerciseId: w.exercises[0].id, direction: -1 }, ctx())).toBe(w);
  });
});

describe("Status über die zentrale Logik", () => {
  it("alle Sätze → vollständig", () => {
    let w = completeAll(start(), 0, 3);
    w = completeAll(w, 1, 2);
    w = applyAction(w, { type: "finish" }, ctx(60));
    const r = workoutStatus(w, plannedFromWorkout(w));
    expect(r.status).toBe("completed");
    expect(r.completionRatio).toBe(1);
  });

  it("entfernte geplante Übung senkt den Erfüllungsgrad", () => {
    const planned = plannedFromWorkout(start());
    let w = start();
    w = applyAction(w, { type: "removeExercise", exerciseId: w.exercises[1].id }, ctx());
    w = completeAll(w, 0, 3);
    w = applyAction(w, { type: "finish" }, ctx(30));
    const r = workoutStatus(w, planned);
    expect(r.status).toBe("partial");
    expect(r.completionRatio).toBe(0.6);
  });

  it("ersetzte Übung zählt für die geplante", () => {
    let w = start();
    w = applyAction(w, { type: "replaceExercise", exerciseId: w.exercises[1].id, newExerciseId: "pull_up", previous: [{ weightKg: null, reps: 8 }] }, ctx());
    w = completeAll(w, 0, 3);
    w = completeAll(w, 1, 2);
    w = applyAction(w, { type: "finish" }, ctx(50));
    expect(workoutStatus(w, plannedFromWorkout(start())).status).toBe("completed");
  });

  it("Aufwärmsätze zählen nicht", () => {
    let w = start();
    const ex = w.exercises[0];
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { weightKg: 40, reps: 10 } }, ctx());
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx());
    w = applyAction(w, { type: "finish" }, ctx(10));
    expect(workoutStatus(w, plannedFromWorkout(w)).status).toBe("aborted");
  });

  it("aktiver Abbruch bleibt Abbruch", () => {
    let w = completeAll(start(), 0, 1);
    w = applyAction(w, { type: "finish", aborted: true }, ctx(10));
    expect(workoutStatus(w, plannedFromWorkout(w)).status).toBe("aborted");
  });

  it("abgeschlossenes Workout ist unveränderlich", () => {
    const w = applyAction(completeAll(start(), 0, 3), { type: "finish" }, ctx(30));
    expect(applyAction(w, { type: "addSet", exerciseId: w.exercises[0].id }, ctx(31))).toBe(w);
  });
});

describe("Kennzahlen", () => {
  it("Volumen nur aus erledigten Arbeitssätzen mit Gewicht", () => {
    let w = completeAll(start(), 0, 2); // 80×8 + 80×7
    w = applyAction(w, { type: "finish" }, ctx(45));
    expect(workoutTotals(w)).toEqual({ workingSets: 2, volumeKg: 1200, reps: 15, durationMinutes: 45 });
    expect(openWorkingSets(w)).toBe(3);
  });

  it("deutsche Dezimalzahlen", () => {
    expect(parseDecimal("82,5")).toBe(82.5);
    expect(parseDecimal(" 80 ")).toBe(80);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("8x")).toBeUndefined();
    expect(parseDecimal("-5")).toBeUndefined();
  });
});

describe("Korrektur gespeicherter Trainings", () => {
  const stored = {
    id: "s1",
    name: "Oberkörper A",
    planVersionId: "v1",
    trainingDayId: "d1",
    isSpontaneous: false,
    scheduledDate: "2026-12-01",
    startedAt: "2026-12-01T17:00:00.000Z",
    finishedAt: "2026-12-01T18:05:00.000Z",
    abortedByUser: false,
    notes: null,
    exercises: [
      {
        id: "e1",
        exerciseId: "barbell_bench_press",
        plannedExerciseId: "pe1",
        plan: { sets: 2, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 120 },
        skipped: false,
        notes: null,
        sets: [
          { id: "x1", type: "working" as const, weightKg: 80, reps: 8, rir: null, completedAt: "2026-12-01T17:10:00.000Z" },
          { id: "x2", type: "working" as const, weightKg: 80, reps: 7, rir: null, completedAt: null },
        ],
      },
    ],
  };

  it("behält IDs und das ursprüngliche Ende", () => {
    let w = workoutForEdit(stored, at(0));
    expect(w.id).toBe("s1");
    expect(w.finishedAt).toBeNull();
    const ex = w.exercises[0];
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: "x2" }, ctx(5));
    expect(w.restEndsAt).toBeNull(); // keine Pause beim Korrigieren
    w = applyAction(w, { type: "finish" }, ctx(10));
    expect(w.finishedAt).toBe("2026-12-01T18:05:00.000Z");
    expect(workoutStatus(w, plannedFromWorkout(w)).status).toBe("completed");
  });
});
