import { describe, expect, it } from "vitest";
import {
  applyAction,
  bestSetE1rm,
  createWorkout,
  exerciseState,
  nextExerciseAfter,
  setE1rm,
  startTimeError,
  workoutProgress,
  type Workout,
  type WorkoutTemplate,
} from "../session";
import { isPermutation, moveItem } from "../../training/reorder";

let n = 0;
const id = () => `id-${++n}`;
const T0 = "2026-12-06T10:00:00.000Z";
const at = (min: number) => new Date(Date.parse(T0) + min * 60000).toISOString();
const ctx = (min = 1) => ({ id, now: at(min) });

const ex = (exerciseId: string, sets: number, supersetGroup: string | null = null) => ({
  exerciseId,
  plannedExerciseId: `pe-${exerciseId}`,
  plan: { sets, repMin: 8, repMax: 12, targetRir: 2, restSeconds: 90 },
  warmupSets: 0,
  previous: [{ weightKg: 50, reps: 10 }],
  recommendation: null,
  supersetGroup,
});

const template: WorkoutTemplate = {
  name: "Push",
  planVersionId: "v1",
  trainingDayId: "d1",
  scheduledDate: "2026-12-06",
  exercises: [ex("barbell_bench_press", 2), ex("dumbbell_lateral_raise", 1, "g1"), ex("cable_triceps_pushdown", 1, "g1"), ex("lat_pulldown", 1)],
};

const start = (): Workout => createWorkout(template, { id, now: T0 });
const complete = (w: Workout, i: number, j = 0, min = 2): Workout =>
  applyAction(w, { type: "completeSet", exerciseId: w.exercises[i].id, setId: w.exercises[i].sets[j].id }, ctx(min));

describe("Übungsleiste und automatischer Übungswechsel", () => {
  it("bleibt bei offenen Sätzen in der Übung und wechselt danach zur nächsten offenen", () => {
    let w = start();
    w = complete(w, 0, 0);
    expect(nextExerciseAfter(w, w.exercises[0].id)).toBe(w.exercises[0].id);
    w = complete(w, 0, 1, 3);
    expect(nextExerciseAfter(w, w.exercises[0].id)).toBe(w.exercises[1].id);
  });

  it("wechselt im Supersatz zum Partner und überspringt erledigte und übersprungene Übungen", () => {
    let w = start();
    w = complete(w, 1);
    expect(nextExerciseAfter(w, w.exercises[1].id)).toBe(w.exercises[2].id);
    w = complete(w, 2, 0, 3);
    w = applyAction(w, { type: "skipExercise", exerciseId: w.exercises[3].id, skipped: true }, ctx(4));
    // Danach bleibt nur noch die erste Übung offen (von vorn).
    expect(nextExerciseAfter(w, w.exercises[2].id)).toBe(w.exercises[0].id);
  });

  it("liefert null, wenn alles erledigt ist", () => {
    let w = start();
    w = complete(w, 0, 0);
    w = complete(w, 0, 1);
    w = complete(w, 1);
    w = complete(w, 2);
    w = complete(w, 3);
    expect(nextExerciseAfter(w, w.exercises[3].id)).toBeNull();
  });

  it("zeigt je Übung erledigt, angefangen, offen oder übersprungen und zählt den Fortschritt", () => {
    let w = start();
    w = complete(w, 0, 0);
    w = complete(w, 1);
    w = applyAction(w, { type: "skipExercise", exerciseId: w.exercises[3].id, skipped: true }, ctx(3));
    expect(w.exercises.map(exerciseState)).toEqual(["partial", "done", "open", "skipped"]);
    // Übersprungene Übungen zählen nicht zum Gesamtfortschritt.
    expect(workoutProgress(w)).toEqual({ done: 2, total: 4 });
  });
});

describe("Vorschlag, eigene Eingabe, erledigt", () => {
  it("markiert nur selbst eingetragene Werte als Eingabe, nicht übernommene Folgesätze", () => {
    let w = start();
    const [s1, s2] = w.exercises[0].sets;
    expect(s1.edited).toBeFalsy();
    w = applyAction(w, { type: "updateSet", exerciseId: w.exercises[0].id, setId: s1.id, patch: { weightKg: 55 } }, ctx());
    expect(w.exercises[0].sets[0]).toMatchObject({ weightKg: 55, edited: true });
    // Folgesatz übernimmt das Gewicht, bleibt aber ein Vorschlag.
    expect(w.exercises[0].sets[1]).toMatchObject({ id: s2.id, weightKg: 55 });
    expect(w.exercises[0].sets[1].edited).toBeFalsy();
  });

  it("Satztyp ändern ist keine Werteingabe", () => {
    let w = start();
    const s1 = w.exercises[0].sets[0];
    w = applyAction(w, { type: "updateSet", exerciseId: w.exercises[0].id, setId: s1.id, patch: { type: "top" } }, ctx());
    expect(w.exercises[0].sets[0].edited).toBeFalsy();
  });
});

describe("Umsortieren während des Trainings", () => {
  it("übernimmt nur eine echte Umordnung derselben Übungen und behält eingetragene Sätze", () => {
    let w = start();
    w = complete(w, 0, 0);
    const ids = w.exercises.map((e) => e.id);
    const moved = applyAction(w, { type: "reorderExercises", order: [ids[3], ids[0], ids[1], ids[2]] }, ctx(3));
    expect(moved.exercises.map((e) => e.id)).toEqual([ids[3], ids[0], ids[1], ids[2]]);
    expect(moved.exercises[1].sets[0].completedAt).not.toBeNull();
    // Duplikate oder fehlende Übungen werden abgelehnt.
    expect(applyAction(w, { type: "reorderExercises", order: [ids[0], ids[0], ids[1], ids[2]] }, ctx(3))).toBe(w);
    expect(applyAction(w, { type: "reorderExercises", order: [ids[0], ids[1], ids[2]] }, ctx(3))).toBe(w);
  });

  it("löst einen Supersatz, wenn seine Übungen getrennt werden", () => {
    const w = start();
    const ids = w.exercises.map((e) => e.id);
    const moved = applyAction(w, { type: "reorderExercises", order: [ids[1], ids[0], ids[2], ids[3]] }, ctx());
    expect(moved.exercises.every((e) => !e.supersetGroup)).toBe(true);
  });

  it("moveItem verschiebt ohne Duplikate (Crunches von Platz 1 auf Platz 3)", () => {
    const list = ["Crunches", "Seitheben", "Bankdrücken", "Dips"];
    const out = moveItem(list, 0, 2);
    expect(out).toEqual(["Seitheben", "Bankdrücken", "Crunches", "Dips"]);
    expect(isPermutation(list, out)).toBe(true);
    expect(isPermutation(list, ["Seitheben", "Seitheben", "Crunches", "Dips"])).toBe(false);
    expect(moveItem(list, 3, 99)).toEqual(list);
  });
});

describe("Einstellungen während des Trainings", () => {
  it("benennt um (getrimmt, nicht leer)", () => {
    const w = start();
    expect(applyAction(w, { type: "renameWorkout", name: "  Push schwer " }, ctx()).name).toBe("Push schwer");
    expect(applyAction(w, { type: "renameWorkout", name: "   " }, ctx())).toBe(w);
  });

  it("Startzeit: nicht in der Zukunft, nicht nach dem ersten Satz, höchstens 24 h zurück", () => {
    let w = start();
    w = complete(w, 0, 0, 10);
    expect(startTimeError(w, at(-30), at(20))).toBeNull();
    expect(applyAction(w, { type: "setStartedAt", startedAt: at(-30) }, ctx(20)).startedAt).toBe(at(-30));
    expect(startTimeError(w, at(25), at(20))).toMatch(/Zukunft/);
    expect(startTimeError(w, at(15), at(20))).toMatch(/ersten erledigten Satz/);
    expect(startTimeError(w, at(-25 * 60), at(20))).toMatch(/24 Stunden/);
    expect(applyAction(w, { type: "setStartedAt", startedAt: at(15) }, ctx(20))).toBe(w);
  });

  it("Zurücksetzen entfernt alle Häkchen, behält Werte und stoppt die Pause", () => {
    let w = start();
    w = complete(w, 0, 0);
    expect(w.restEndsAt).not.toBeNull();
    const reset = applyAction(w, { type: "resetWorkout" }, ctx(3));
    expect(reset.exercises.flatMap((e) => e.sets).every((s) => s.completedAt === null)).toBe(true);
    expect(reset.exercises[0].sets[0].weightKg).toBe(50);
    expect(reset.restEndsAt).toBeNull();
  });
});

describe("Pausentimer", () => {
  it("merkt sich die Länge und startet mit „Neu starten“ wieder von vorn", () => {
    let w = start();
    w = complete(w, 0, 0, 2);
    expect(w.restTotalSeconds).toBe(90);
    expect(w.restEndsAt).toBe(new Date(Date.parse(at(2)) + 90_000).toISOString());
    w = applyAction(w, { type: "adjustRest", seconds: -15 }, ctx(2));
    const restarted = applyAction(w, { type: "resetRest" }, ctx(3));
    expect(restarted.restEndsAt).toBe(new Date(Date.parse(at(3)) + 90_000).toISOString());
    // Auch eine angehaltene Pause startet neu (und läuft dann).
    const paused = applyAction(w, { type: "pauseRest" }, ctx(2.5));
    const again = applyAction(paused, { type: "resetRest" }, ctx(3));
    expect(again.restPausedSeconds).toBeNull();
    expect(again.restEndsAt).toBe(restarted.restEndsAt);
    // Ohne laufende Pause passiert nichts.
    const stopped = applyAction(w, { type: "stopRest" }, ctx(3));
    expect(applyAction(stopped, { type: "resetRest" }, ctx(4))).toBe(stopped);
  });
});

describe("Geschätztes 1RM", () => {
  it("rechnet nach Epley, ohne Gewicht oder über 15 Wdh. gibt es keinen Wert", () => {
    expect(setE1rm({ weightKg: 100, reps: 5 })).toBeCloseTo(116.7, 1);
    expect(setE1rm({ weightKg: 100, reps: 1 })).toBe(100);
    expect(setE1rm({ weightKg: null, reps: 10 })).toBeNull();
    expect(setE1rm({ weightKg: 50, reps: 20 })).toBeNull();
    expect(bestSetE1rm([{ weightKg: 75, reps: 10 }, { weightKg: 80, reps: 8 }, { weightKg: null, reps: 12 }])).toBeCloseTo(101.3, 1);
    expect(bestSetE1rm([])).toBeNull();
  });
});
