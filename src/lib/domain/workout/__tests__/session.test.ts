import { describe, expect, it } from "vitest";
import {
  activeMinutes,
  activeSeconds,
  applyAction,
  restSecondsFor,
  supersetLabels,
  createWorkout,
  openWorkingSets,
  parseDecimal,
  workoutForEdit,
  workoutForResume,
  nextSetType,
  rirToRpe,
  rpeToRir,
  plannedFromWorkout,
  workoutStatus,
  workoutTotals,
  type Workout,
  type WorkoutTemplate,
  implausibleWeight,
  updateSetWithCarry,
  warmupRamp,
  currentSet,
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
    // Aufwärmsatz als Rampe zum ersten Arbeitsgewicht (60 % von 80 kg, auf 2,5 kg gerundet)
    expect([bench.sets[0].weightKg, bench.sets[0].reps]).toEqual([47.5, 5]);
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

  it("Abhaken ist idempotent: ein Doppelklick lässt den Satz erledigt und die Pause laufen", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w1 = applyAction(w0, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx(5));
    const w2 = applyAction(w1, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx(5));
    expect(w2).toBe(w1);
    expect(w2.exercises[0].sets[1].completedAt).toBe(at(5));
    expect(w2.restEndsAt).not.toBeNull();
  });

  it("Wiedereröffnen ist eine eigene Aktion und ändert offene Sätze nicht", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    expect(applyAction(w0, { type: "reopenSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx())).toBe(w0);
    const w1 = applyAction(w0, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx());
    const w2 = applyAction(w1, { type: "reopenSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx(2));
    expect(w2.exercises[0].sets[1].completedAt).toBeNull();
  });

  it("ungültige Eingaben werden weder gerundet noch begrenzt, sondern zu „keine Angabe“", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 82.456, reps: 999, rir: 1.3 } }, ctx());
    expect(w.exercises[0].sets[1]).toMatchObject({ weightKg: null, reps: null, rir: null });
  });

  it("gültige Eingaben werden unverändert übernommen", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const w = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 82.25, reps: 8, rir: 1.5 } }, ctx());
    expect(w.exercises[0].sets[1]).toMatchObject({ weightKg: 82.25, reps: 8, rir: 1.5 });
  });

  it("Latziehen-Fall: −40 kg und 99 RIR fallen nicht auf alte Werte zurück und werden nicht begrenzt", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const setId = ex.sets[2].id;
    let w = applyAction(w0, { type: "updateSet", exerciseId: ex.id, setId, patch: { weightKg: 40.5, reps: 10, rir: 2 } }, ctx());
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId, patch: { weightKg: -40, rir: 99 } }, ctx());
    expect(w.exercises[0].sets[2]).toMatchObject({ weightKg: null, rir: null, reps: 10 });
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId, patch: { reps: 1.5 } }, ctx());
    expect(w.exercises[0].sets[2].reps).toBeNull();
  });

  it("ein Satz mit ungültigen Werten lässt sich nicht abhaken", () => {
    const w0 = start();
    const ex = w0.exercises[0];
    const broken: Workout = {
      ...w0,
      exercises: w0.exercises.map((e, i) =>
        i === 0 ? { ...e, sets: e.sets.map((s, j) => (j === 1 ? { ...s, weightKg: 40, reps: 8, rir: 99 } : s)) } : e,
      ),
    };
    expect(applyAction(broken, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx())).toBe(broken);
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

describe("Satzpause", () => {
  it("lässt sich anhalten und mit der Restzeit fortsetzen", () => {
    let w = completeAll(start(), 0, 1); // Pause 150 s ab Minute 2
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(2)) + 150_000).toISOString());
    w = applyAction(w, { type: "pauseRest" }, { id, now: new Date(Date.parse(at(2)) + 50_000).toISOString() });
    expect(w.restEndsAt).toBeNull();
    expect(w.restPausedSeconds).toBe(100);
    w = applyAction(w, { type: "adjustRest", seconds: 15 }, ctx(5));
    expect(w.restPausedSeconds).toBe(115);
    w = applyAction(w, { type: "resumeRest" }, ctx(10));
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(10)) + 115_000).toISOString());
    expect(w.restPausedSeconds).toBeNull();
  });

  it("Pausenänderungen gelten nicht als Datenänderung (kein Sync)", () => {
    const w = completeAll(start(), 0, 1);
    const paused = applyAction(w, { type: "pauseRest" }, ctx(3));
    expect(paused.updatedAt).toBe(w.updatedAt);
  });

  it("startet keine Pause direkt vor einem Drop-Satz", () => {
    let w = start();
    const ex = w.exercises[0];
    const working = ex.sets.filter((x) => x.type === "working");
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: working[2].id, patch: { type: "drop" } }, ctx(1));
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: working[1].id }, ctx(2));
    expect(w.restEndsAt).toBeNull();
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: working[2].id }, ctx(3));
    expect(w.restEndsAt).not.toBeNull();
  });
});

describe("Satztyp und Anstrengung", () => {
  it("wechselt reihum zwischen Arbeits-, Aufwärm- und Drop-Satz", () => {
    expect(nextSetType("working")).toBe("warmup");
    expect(nextSetType("warmup")).toBe("drop");
    expect(nextSetType("drop")).toBe("working");
  });

  it("rechnet RPE und RIR ineinander um (RPE = 10 − RIR)", () => {
    expect(rirToRpe(2)).toBe(8);
    expect(rpeToRir(8.5)).toBe(1.5);
    expect(rpeToRir(null)).toBeNull();
    // Kein stilles Begrenzen: eine RPE über 10 ergibt eine ungültige RIR, die nicht gespeichert wird.
    expect(rpeToRir(12)).toBe(-2);
  });

  it("Aufwärmsätze zählen nach dem Umstellen nicht mehr als Arbeitssatz", () => {
    let w = completeAll(start(), 0, 2);
    const ex = w.exercises[0];
    const firstWorking = ex.sets.find((x) => x.type === "working")!;
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: firstWorking.id, patch: { type: "warmup" } }, ctx(4));
    expect(workoutTotals(w).workingSets).toBe(1);
  });
});

describe("Fortsetzen auf einem anderen Gerät", () => {
  it("übernimmt IDs, Serverstand und frische Vorwerte", () => {
    const w = workoutForResume(
      {
        id: "s1",
        name: "Oberkörper A",
        planVersionId: "v1",
        trainingDayId: "d1",
        isSpontaneous: false,
        scheduledDate: "2026-12-06",
        startedAt: T0,
        abortedByUser: false,
        notes: null,
        exercises: [
          {
            id: "e1",
            exerciseId: "barbell_bench_press",
            plannedExerciseId: "pe1",
            plan: { sets: 3, repMin: 6, repMax: 10, targetRir: 2, restSeconds: 150 },
            skipped: false,
            notes: null,
            sets: [{ id: "x1", type: "working", weightKg: 80, reps: 8, rir: null, completedAt: at(5) }],
          },
        ],
      },
      { updatedAt: at(6), previous: new Map([["barbell_bench_press", [{ weightKg: 77.5, reps: 8 }]]]), recommendations: new Map() },
    );
    expect(w.id).toBe("s1");
    expect(w.updatedAt).toBe(at(6));
    expect(w.finishedAt).toBeNull();
    expect(w.editOf).toBeUndefined();
    expect(w.exercises[0].previous).toEqual([{ weightKg: 77.5, reps: 8 }]);
    expect(w.exercises[0].sets[0].completedAt).toBe(at(5));
  });
});

describe("Training pausieren", () => {
  const fresh = () => createWorkout(template, { id, now: T0 });

  it("zieht Pausen von der Dauer ab und friert die Uhr während der Pause ein", () => {
    let w = applyAction(fresh(), { type: "pauseWorkout" }, ctx(20));
    expect(w.pausedAt).toBe(at(20));
    expect(activeSeconds(w, at(35))).toBe(20 * 60);
    w = applyAction(w, { type: "resumeWorkout" }, ctx(30));
    expect(w.pausedAt).toBeNull();
    expect(w.pausedSeconds).toBe(600);
    expect(activeSeconds(w, at(45))).toBe(35 * 60);
    w = applyAction(w, { type: "finish" }, ctx(60));
    expect(workoutTotals(w).durationMinutes).toBe(50);
  });

  it("schließt eine laufende Pause beim Beenden ab", () => {
    let w = applyAction(fresh(), { type: "pauseWorkout" }, ctx(40));
    w = applyAction(w, { type: "finish" }, ctx(55));
    expect(w.pausedAt).toBeNull();
    expect(w.pausedSeconds).toBe(15 * 60);
    expect(activeMinutes(w)).toBe(40);
  });

  it("hält eine laufende Satzpause mit an", () => {
    let w = applyAction(fresh(), { type: "startRest", seconds: 120 }, ctx(10));
    w = applyAction(w, { type: "pauseWorkout" }, { id, now: new Date(Date.parse(at(10)) + 30000).toISOString() });
    expect(w.restEndsAt).toBeNull();
    expect(w.restPausedSeconds).toBe(90);
  });

  it("ignoriert doppeltes Pausieren und Fortsetzen ohne Pause", () => {
    const p = applyAction(fresh(), { type: "pauseWorkout" }, ctx(5));
    expect(applyAction(p, { type: "pauseWorkout" }, ctx(9))).toBe(p);
    const f = fresh();
    expect(applyAction(f, { type: "resumeWorkout" }, ctx(5))).toBe(f);
  });

  it("behält die Pausenzeit bei der Korrektur eines gespeicherten Trainings", () => {
    const w = workoutForEdit(
      { id: "s1", name: "A", planVersionId: null, trainingDayId: null, isSpontaneous: true, scheduledDate: null, startedAt: T0, finishedAt: at(70), abortedByUser: false, notes: null, pausedSeconds: 600, exercises: [] },
      at(100),
    );
    const done = applyAction(w, { type: "finish" }, ctx(100));
    expect(done.finishedAt).toBe(at(70));
    expect(activeMinutes(done)).toBe(60);
    expect(applyAction(w, { type: "pauseWorkout" }, ctx(101))).toBe(w);
  });
});

describe("Supersätze", () => {
  const three = (): Workout => {
    const w = createWorkout(template, { id, now: T0 });
    return applyAction(w, { type: "addExercise", newExerciseId: "cable_row", previous: [] }, ctx(1));
  };
  const working = (w: Workout, i: number) => w.exercises[i].sets.filter((s) => s.type === "working");

  it("verbindet mit der nächsten Übung und beschriftet A1/A2", () => {
    const w = applyAction(three(), { type: "toggleSuperset", exerciseId: three().exercises[0].id }, ctx(2));
    const base = three();
    const linked = applyAction(base, { type: "toggleSuperset", exerciseId: base.exercises[0].id }, ctx(2));
    expect(linked.exercises[0].supersetGroup).toBeTruthy();
    expect(linked.exercises[0].supersetGroup).toBe(linked.exercises[1].supersetGroup);
    expect(linked.exercises[2].supersetGroup).toBeNull();
    const labels = supersetLabels(linked);
    expect([labels.get(linked.exercises[0].id), labels.get(linked.exercises[1].id)]).toEqual(["A1", "A2"]);
    expect(w.exercises).toHaveLength(3);
  });

  it("startet die Pause erst nach der letzten Übung der Runde", () => {
    const base = three();
    let w = applyAction(base, { type: "toggleSuperset", exerciseId: base.exercises[0].id }, ctx(2));
    const a = w.exercises[0];
    const b = w.exercises[1];
    w = applyAction(w, { type: "updateSet", exerciseId: a.id, setId: working(w, 0)[0].id, patch: { reps: 8, weightKg: 80 } }, ctx(3));
    w = applyAction(w, { type: "toggleSet", exerciseId: a.id, setId: working(w, 0)[0].id }, ctx(3));
    expect(w.restEndsAt).toBeNull();
    w = applyAction(w, { type: "updateSet", exerciseId: b.id, setId: working(w, 1)[0].id, patch: { reps: 10, weightKg: 60 } }, ctx(4));
    w = applyAction(w, { type: "toggleSet", exerciseId: b.id, setId: working(w, 1)[0].id }, ctx(4));
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(4)) + 90 * 1000).toISOString());
  });

  it("löst eine Gruppe beim Entfernen oder Umsortieren sauber auf", () => {
    const base = three();
    let w = applyAction(base, { type: "toggleSuperset", exerciseId: base.exercises[0].id }, ctx(2));
    w = applyAction(w, { type: "moveExercise", exerciseId: w.exercises[2].id, direction: -1 }, ctx(3));
    // Reihenfolge A, C, B: Supersatz ist nicht mehr zusammenhängend → aufgelöst
    expect(w.exercises.map((e) => e.supersetGroup)).toEqual([null, null, null]);
    let v = applyAction(base, { type: "toggleSuperset", exerciseId: base.exercises[1].id }, ctx(2));
    v = applyAction(v, { type: "toggleSuperset", exerciseId: v.exercises[0].id }, ctx(3));
    expect(new Set(v.exercises.map((e) => e.supersetGroup)).size).toBe(1);
    v = applyAction(v, { type: "toggleSuperset", exerciseId: v.exercises[1].id }, ctx(4));
    expect(v.exercises.map((e) => e.supersetGroup)).toEqual([null, null, null]);
  });
});

describe("eigene Standardpause", () => {
  it("hat Vorrang vor der Planvorgabe", () => {
    let w = createWorkout(template, { id, now: T0 });
    expect(restSecondsFor(w.exercises[0], w.context?.exercisePrefs)).toBe(150);
    w = applyAction(w, { type: "setExercisePref", exerciseId: "barbell_bench_press", pref: { restSeconds: 200, note: "Bank Stufe 3" } }, ctx(1));
    expect(restSecondsFor(w.exercises[0], w.context?.exercisePrefs)).toBe(200);
    const set = w.exercises[0].sets.find((s) => s.type === "working")!;
    w = applyAction(w, { type: "toggleSet", exerciseId: w.exercises[0].id, setId: set.id }, ctx(2));
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(2)) + 200 * 1000).toISOString());
  });
});

describe("Satzerfassung mit wenig Tippen", () => {
  it("übernimmt ein geändertes Gewicht in folgende offene Sätze mit dem alten Wert", () => {
    let w = start();
    const ex = w.exercises[0];
    const [s1, s2, s3] = ex.sets.filter((s) => s.type === "working");
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: s1.id, patch: { weightKg: 82.5 } }, ctx(2));
    expect(w.exercises[0].sets.filter((s) => s.type === "working").map((s) => s.weightKg)).toEqual([82.5, 82.5, 82.5]);
    // Bewusst abweichender Satz bleibt, erledigte Sätze bleiben
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: s3.id, patch: { weightKg: 75 } }, ctx(3));
    w = applyAction(w, { type: "toggleSet", exerciseId: ex.id, setId: s1.id }, ctx(4));
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: s2.id, patch: { weightKg: 85 } }, ctx(5));
    expect(w.exercises[0].sets.filter((s) => s.type === "working").map((s) => s.weightKg)).toEqual([82.5, 85, 75]);
  });

  it("ändert keinen erledigten Satz und keine Sätze anderen Typs", () => {
    const sets = [
      { id: "a", type: "working" as const, weightKg: 80, reps: 8, rir: null, completedAt: "x" },
      { id: "b", type: "working" as const, weightKg: 80, reps: 8, rir: null, completedAt: null },
      { id: "c", type: "drop" as const, weightKg: 80, reps: 8, rir: null, completedAt: null },
    ];
    expect(updateSetWithCarry(sets, "a", { weightKg: 90 }).map((s) => s.weightKg)).toEqual([90, 80, 80]);
    expect(updateSetWithCarry(sets, "b", { weightKg: 90 }).map((s) => s.weightKg)).toEqual([80, 90, 80]);
  });

  it("Aufwärmrampe nur mit bekanntem Arbeitsgewicht", () => {
    expect(warmupRamp(100, 3)).toEqual([
      { weightKg: 40, reps: 8 },
      { weightKg: 60, reps: 5 },
      { weightKg: 80, reps: 3 },
    ]);
    expect(warmupRamp(null, 2)).toEqual([
      { weightKg: null, reps: null },
      { weightKg: null, reps: null },
    ]);
  });

  it("übernimmt Top-/Back-off-Struktur der letzten Einheit", () => {
    const w = createWorkout(
      {
        ...template,
        exercises: [
          {
            ...template.exercises[0],
            warmupSets: 0,
            previous: [
              { weightKg: 100, reps: 5, type: "top" },
              { weightKg: 85, reps: 8, type: "backoff" },
              { weightKg: 85, reps: 7, type: "backoff" },
            ],
            recommendation: { id: "r", kind: "increase_weight", reason: "", targets: [{ weightKg: 102.5, reps: 5 }] },
          },
        ],
      },
      { id, now: T0 },
    );
    expect(w.exercises[0].sets.map((s) => [s.type, s.weightKg, s.reps])).toEqual([
      ["top", 102.5, 5],
      ["backoff", 85, 8],
      ["backoff", 85, 7],
    ]);
  });

  it("warnt bei unplausiblem Gewicht (Tippfehler)", () => {
    expect(implausibleWeight(800, [{ weightKg: 80, reps: 8 }])).toMatch(/Tippfehler/);
    expect(implausibleWeight(85, [{ weightKg: 80, reps: 8 }])).toBeNull();
    expect(implausibleWeight(800, [])).toBeNull();
  });
});

describe("currentSet (Fokus im Training)", () => {
  it("beginnt beim ersten offenen Satz und springt nach dem Abhaken weiter", () => {
    let w = start();
    const ex = w.exercises[0];
    expect(currentSet(w)).toEqual({ exId: ex.id, setId: ex.sets[0].id });
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { weightKg: 40, reps: 10 } }, ctx());
    w = applyAction(w, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx());
    expect(currentSet(w)?.setId).toBe(ex.sets[1].id);
  });

  it("lässt übergangene Aufwärmsätze zurück, statt den Fokus dort festzuhalten", () => {
    let w = start();
    const ex = w.exercises[0];
    // Aufwärmsatz (Index 0) offen lassen, ersten Arbeitssatz abhaken
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 80, reps: 8 } }, ctx());
    w = applyAction(w, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[1].id }, ctx());
    expect(currentSet(w)?.setId).toBe(ex.sets[2].id);
  });

  it("alle Arbeitssätze erledigt, Aufwärmsatz ausgelassen: Fokus springt zur nächsten Übung", () => {
    let w = start();
    const [a, b] = w.exercises;
    w = completeAll(w, 0, 3);
    expect(w.exercises[0].sets[0].completedAt).toBeNull(); // Aufwärmsatz offen
    expect(currentSet(w)).toEqual({ exId: b.id, setId: b.sets[0].id });
    expect(a.id).not.toBe(b.id);
  });

  it("überspringt erledigte und übersprungene Übungen; ohne offene Sätze gibt es keinen Fokus", () => {
    let w = start();
    const [a, b] = w.exercises;
    w = applyAction(w, { type: "skipExercise", exerciseId: a.id, skipped: true }, ctx());
    expect(currentSet(w)).toEqual({ exId: b.id, setId: b.sets[0].id });
    w = applyAction(w, { type: "skipExercise", exerciseId: b.id, skipped: true }, ctx());
    expect(currentSet(w)).toBeNull();
  });
});

describe("Aufwärmrampe folgt dem eingetragenen Arbeitsgewicht", () => {
  const noPrev: WorkoutTemplate = {
    ...template,
    exercises: [{ ...template.exercises[0], warmupSets: 2, previous: [] }],
  };

  it("erstes Training ohne Vorwerte: Gewicht im ersten Arbeitssatz füllt die leeren Aufwärmsätze", () => {
    let w = createWorkout(noPrev, { id, now: T0 });
    const ex = w.exercises[0];
    expect(ex.sets.slice(0, 2).map((s) => s.weightKg)).toEqual([null, null]);
    const firstWork = ex.sets[2];
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: firstWork.id, patch: { weightKg: 100 } }, ctx());
    expect(w.exercises[0].sets.slice(0, 2).map((s) => [s.weightKg, s.reps])).toEqual([
      [50, 8],
      [75, 3],
    ]);
  });

  it("selbst geänderte oder erledigte Aufwärmsätze bleiben unverändert", () => {
    let w = createWorkout(noPrev, { id, now: T0 });
    const ex = w.exercises[0];
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[0].id, patch: { weightKg: 20, reps: 10 } }, ctx());
    w = applyAction(w, { type: "completeSet", exerciseId: ex.id, setId: ex.sets[0].id }, ctx());
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 60 } }, ctx());
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[2].id, patch: { weightKg: 100 } }, ctx());
    expect(w.exercises[0].sets.slice(0, 2).map((s) => s.weightKg)).toEqual([20, 60]);
  });

  it("Vorschlag aus dem Vortraining wird bei neuem Arbeitsgewicht mitgezogen", () => {
    let w = start(); // Vorwert 80 kg → Aufwärmsatz 60 % = 47,5 kg
    const ex = w.exercises[0];
    expect(ex.sets[0].weightKg).toBe(47.5);
    w = applyAction(w, { type: "updateSet", exerciseId: ex.id, setId: ex.sets[1].id, patch: { weightKg: 100 } }, ctx());
    expect(w.exercises[0].sets[0].weightKg).toBe(60);
  });
});
